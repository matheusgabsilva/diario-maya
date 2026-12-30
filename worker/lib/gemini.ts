import { z } from "zod";

export const scannedMedicationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  dosage: z.string().trim().max(100).default(""),
  schedule_text: z.string().trim().max(200).default(""),
  notes: z.string().trim().max(400).default(""),
});

const geminiPayloadSchema = z.object({
  medications: z.array(scannedMedicationSchema).max(20),
});

export type ScannedMedication = z.infer<typeof scannedMedicationSchema>;

const EXTRACTION_PROMPT = [
  "Você é um assistente que lê receitas veterinárias em português (foto ou PDF).",
  "Extraia SOMENTE os medicamentos claramente legíveis na receita.",
  "Não invente medicamentos, doses ou horários que não estejam escritos.",
  "Para cada medicamento, preencha:",
  "- name: nome do medicamento (ex.: Fenobarbital, Levetiracetam, Brometo de potássio)",
  "- dosage: dose e apresentação (ex.: 50 mg, 1/2 comprimido, 0,5 mL)",
  "- schedule_text: frequência/horário (ex.: 12/12h, 1x ao dia)",
  "- notes: orientações adicionais curtas (ex.: dar após comer, via oral, duração)",
  "Se nenhum medicamento for encontrado ou a imagem não for uma receita, retorne medications: [].",
].join("\n");

function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const chunkSize = 0x2000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(""));
}

const GEMINI_TIMEOUT_MS = 20_000;

export interface GeminiModelConfig {
  readonly id: string;
  readonly thinkingLevel?: "LOW" | "MEDIUM" | "HIGH";
}

export const GEMINI_PRESCRIPTION_MODELS: readonly GeminiModelConfig[] = [
  // Official replacement for retired gemini-2.5-flash; defaults to minimal thinking for fast JSON extraction.
  { id: "gemini-3.5-flash-lite" },
  // Current Gemini 4 & 3.8 Free-Tier multimodal fallbacks with low thinking latency.
  { id: "gemini-helium", thinkingLevel: "LOW" },
  { id: "gemini-3.8-flash", thinkingLevel: "LOW" },
];

export type GeminiErrorCode =
  | "auth_error"
  | "rate_limited"
  | "invalid_input"
  | "upstream_error"
  | "parse_error";

export class GeminiApiError extends Error {
  readonly code: GeminiErrorCode;
  readonly status?: number;
  readonly model?: string;

  constructor(
    message: string,
    code: GeminiErrorCode,
    options?: { status?: number; model?: string }
  ) {
    super(message);
    this.name = "GeminiApiError";
    this.code = code;
    this.status = options?.status;
    this.model = options?.model;
  }
}

export interface PrescriptionExtractionResult {
  medications: ScannedMedication[];
  model: string;
}

interface GeminiResponsePart {
  text?: string;
  thought?: boolean;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiResponsePart[];
    };
  }>;
}

interface GeminiErrorPayload {
  error?: {
    message?: string;
    status?: string;
    details?: Array<{ reason?: string }>;
  };
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    medications: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          dosage: { type: "STRING" },
          schedule_text: { type: "STRING" },
          notes: { type: "STRING" },
        },
        required: ["name", "dosage", "schedule_text", "notes"],
      },
    },
  },
  required: ["medications"],
} as const;

function sanitizeProviderMessage(rawBody: string): { message: string; isInvalidKey: boolean } {
  let message = "";
  let isInvalidKey = false;
  try {
    const parsed = JSON.parse(rawBody) as GeminiErrorPayload;
    const err = parsed.error;
    if (err?.message) {
      message = err.message;
    }
    const reasons = err?.details?.map((d) => d.reason ?? "").join(" ") ?? "";
    if (
      /API_KEY_INVALID|API key not valid|API_KEY_EXPIRED|PERMISSION_DENIED/i.test(
        `${message} ${err?.status ?? ""} ${reasons}`
      )
    ) {
      isInvalidKey = true;
    }
  } catch {
    message = rawBody;
  }
  const clean = message.replace(/\s+/g, " ").trim().slice(0, 180);
  return { message: clean, isInvalidKey };
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function normalizeParsedPayload(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== "object" || !("medications" in parsed)) {
    return parsed;
  }
  const meds = (parsed as { medications?: unknown }).medications;
  if (!Array.isArray(meds)) {
    return parsed;
  }
  return {
    medications: meds
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => ({
        name: clampString(item.name, 100),
        dosage: clampString(item.dosage, 100),
        schedule_text: clampString(item.schedule_text, 200),
        notes: clampString(item.notes, 400),
      }))
      .filter((item) => item.name.length > 0)
      .slice(0, 20),
  };
}

function isRetryableStatus(status: number): boolean {
  return status === 404 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export async function extractMedicationsFromPrescription(
  apiKey: string,
  fileBytes: Uint8Array,
  mimeType: string,
  fetchImpl: typeof fetch = fetch
): Promise<PrescriptionExtractionResult> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiApiError("GEMINI_API_KEY vazia.", "auth_error");
  }

  const encodedData = bytesToBase64(fileBytes);
  let lastError: GeminiApiError | null = null;
  let sawRateLimit = false;

  for (const model of GEMINI_PRESCRIPTION_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`;

    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    };
    if (model.thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel: model.thinkingLevel };
    }

    const body = {
      contents: [
        {
          role: "user",
          parts: [
            { text: EXTRACTION_PROMPT },
            {
              inlineData: {
                mimeType,
                data: encodedData,
              },
            },
          ],
        },
      ],
      generationConfig,
    };

    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": trimmedKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });

    if (!res.ok) {
      const rawBody = await res.text().catch(() => "");
      const { message: detail, isInvalidKey } = sanitizeProviderMessage(rawBody);
      const summary = `Gemini API (${model.id}) retornou status ${res.status}${detail ? `: ${detail}` : ""}`;

      if (res.status === 401 || res.status === 403 || isInvalidKey) {
        throw new GeminiApiError(summary, "auth_error", { status: res.status, model: model.id });
      }
      if (res.status === 400) {
        throw new GeminiApiError(summary, "invalid_input", { status: res.status, model: model.id });
      }
      if (res.status === 429) {
        sawRateLimit = true;
        lastError = new GeminiApiError(summary, "rate_limited", { status: res.status, model: model.id });
      } else {
        lastError = new GeminiApiError(summary, "upstream_error", { status: res.status, model: model.id });
      }

      if (isRetryableStatus(res.status)) {
        continue;
      }
      throw lastError;
    }

    const json = (await res.json()) as GeminiGenerateContentResponse;
    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const rawText = parts
      .filter((part) => !part.thought && typeof part.text === "string")
      .map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!rawText) {
      return { medications: [], model: model.id };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(stripCodeFences(rawText));
    } catch {
      throw new GeminiApiError("Resposta da IA não retornou JSON válido.", "parse_error", {
        model: model.id,
      });
    }

    const validated = geminiPayloadSchema.safeParse(normalizeParsedPayload(parsedJson));
    if (!validated.success) {
      throw new GeminiApiError("Resposta da IA em formato inesperado.", "parse_error", {
        model: model.id,
      });
    }
    return { medications: validated.data.medications, model: model.id };
  }

  if (sawRateLimit && lastError) {
    throw new GeminiApiError(lastError.message, "rate_limited", {
      status: 429,
      model: lastError.model,
    });
  }
  throw lastError ?? new GeminiApiError("Nenhum modelo Gemini disponível respondeu.", "upstream_error");
}
