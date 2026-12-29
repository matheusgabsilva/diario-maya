import { describe, expect, it } from "vitest";
import { medicationBatchSchema, pinSchema, seizureInputSchema } from "../validation.ts";

describe("validation schemas", () => {
  it("validates 4-6 digit numeric PINs only", () => {
    expect(pinSchema.safeParse("1234").success).toBe(true);
    expect(pinSchema.safeParse("123456").success).toBe(true);
    expect(pinSchema.safeParse("123").success).toBe(false);
    expect(pinSchema.safeParse("1234567").success).toBe(false);
    expect(pinSchema.safeParse("12ab").success).toBe(false);
  });

  it("rejects unsafe javascript: URLs in seizure video_url", () => {
    const base = {
      occurred_at: "2026-12-29T14:30",
      duration_bucket: "1-2 min" as const,
      seizure_type: "generalizada" as const,
    };

    expect(seizureInputSchema.safeParse({ ...base, video_url: "https://youtu.be/abc" }).success).toBe(true);
    expect(seizureInputSchema.safeParse({ ...base, video_url: "" }).success).toBe(true);
    expect(seizureInputSchema.safeParse({ ...base, video_url: "javascript:alert(1)" }).success).toBe(false);
  });

  it("validates medication batch payload", () => {
    const valid = medicationBatchSchema.safeParse({
      batchId: "batch-12345678",
      medications: [
        {
          name: "Fenobarbital",
          dosage: "50 mg",
          schedule_text: "12/12h",
          started_at: "2026-12-29",
        },
      ],
    });
    expect(valid.success).toBe(true);

    const empty = medicationBatchSchema.safeParse({
      batchId: "batch-12345678",
      medications: [],
    });
    expect(empty.success).toBe(false);
  });
});
