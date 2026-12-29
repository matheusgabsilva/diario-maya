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

const GEMINI_TIMEOUT_MS = 25_000;

export async function extractMedicationsFromPrescription(
  apiKey: string,
  fileBytes: Uint8Array,
  mimeType: string
): Promise<ScannedMedication[]> {
  const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

  const body = {
    contents: [
      {
        parts: [
          { text: EXTRACTION_PROMPT },
          {
            inlineData: {
              mimeType,
              data: bytesToBase64(fileBytes),
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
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
      },
    },
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`Gemini API retornou status ${res.status}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    return [];
  }

  const parsedJson = JSON.parse(rawText);
  const validated = geminiPayloadSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error("Resposta da IA em formato inesperado.");
  }
  return validated.data.medications;
}
