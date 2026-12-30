import { describe, expect, it, vi } from "vitest";
import {
  extractMedicationsFromPrescription,
  GEMINI_PRESCRIPTION_MODELS,
  GeminiApiError,
} from "../gemini.ts";

const SAMPLE_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("extractMedicationsFromPrescription", () => {
  it("calls primary model without deprecated temperature and trims apiKey", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    medications: [
                      {
                        name: "Fenobarbital",
                        dosage: "50 mg",
                        schedule_text: "12/12h",
                        notes: "Via oral após alimentação",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      })
    );

    const result = await extractMedicationsFromPrescription(
      "  test-api-key \n",
      SAMPLE_BYTES,
      "image/jpeg",
      fetchMock
    );

    expect(result.model).toBe(GEMINI_PRESCRIPTION_MODELS[0].id);
    expect(result.medications).toEqual([
      {
        name: "Fenobarbital",
        dosage: "50 mg",
        schedule_text: "12/12h",
        notes: "Via oral após alimentação",
      },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(`/models/${GEMINI_PRESCRIPTION_MODELS[0].id}:generateContent`);
    const headers = init?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-api-key");

    const sentBody = JSON.parse(String(init?.body));
    expect(sentBody.contents[0].role).toBe("user");
    expect(sentBody.generationConfig).not.toHaveProperty("temperature");
    expect(sentBody.generationConfig).not.toHaveProperty("thinkingConfig");
    expect(sentBody.generationConfig.responseMimeType).toBe("application/json");
  });

  it("ignores thought parts, strips markdown fences, and clamps oversized fields", async () => {
    const longNotes = "A".repeat(450);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: "Analisando a imagem da receita..." },
                {
                  text:
                    "```json\n" +
                    JSON.stringify({
                      medications: [
                        {
                          name: "Levetiracetam",
                          dosage: "250 mg",
                          schedule_text: "8/8h",
                          notes: longNotes,
                        },
                        {
                          name: "   ",
                          dosage: "",
                          schedule_text: "",
                          notes: "",
                        },
                      ],
                    }) +
                    "\n```",
                },
              ],
            },
          },
        ],
      })
    );

    const result = await extractMedicationsFromPrescription(
      "test-key",
      SAMPLE_BYTES,
      "application/pdf",
      fetchMock
    );

    expect(result.medications).toHaveLength(1);
    expect(result.medications[0].name).toBe("Levetiracetam");
    expect(result.medications[0].notes).toHaveLength(400);
  });

  it("falls back to next model on 404 or 503 and sends LOW thinkingLevel", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { message: "models/gemini-3.5-flash-lite is unavailable", status: "NOT_FOUND" } },
          404
        )
      )
      .mockResolvedValueOnce(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      medications: [
                        {
                          name: "Brometo de potássio",
                          dosage: "1 mL",
                          schedule_text: "1x ao dia",
                          notes: "",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        })
      );

    const result = await extractMedicationsFromPrescription(
      "test-key",
      SAMPLE_BYTES,
      "image/png",
      fetchMock
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.model).toBe(GEMINI_PRESCRIPTION_MODELS[1].id);
    expect(result.medications[0].name).toBe("Brometo de potássio");

    const [, secondInit] = fetchMock.mock.calls[1];
    const secondBody = JSON.parse(String(secondInit?.body));
    expect(secondBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
  });

  it("does not retry fallback models when API key is invalid", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            message: "API key not valid. Please pass a valid API key.",
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        400
      )
    );

    await expect(
      extractMedicationsFromPrescription("bad-key", SAMPLE_BYTES, "image/jpeg", fetchMock)
    ).rejects.toMatchObject({
      name: "GeminiApiError",
      code: "auth_error",
      status: 400,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("classifies exhausted quota across all models as rate_limited", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      jsonResponse({ error: { message: "Resource exhausted", status: "RESOURCE_EXHAUSTED" } }, 429)
    );

    let caught: unknown;
    try {
      await extractMedicationsFromPrescription("test-key", SAMPLE_BYTES, "image/jpeg", fetchMock);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GeminiApiError);
    expect((caught as GeminiApiError).code).toBe("rate_limited");
    expect(fetchMock).toHaveBeenCalledTimes(GEMINI_PRESCRIPTION_MODELS.length);
  });
});
