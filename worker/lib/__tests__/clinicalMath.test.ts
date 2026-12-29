import { describe, expect, it } from "vitest";
import {
  computeDaysWithoutSeizure,
  enrichSeizures,
  parseClinicalTimestamp,
  toBrtDateTimePrefix,
  type SeizureRow,
} from "../clinicalMath.ts";

function makeRow(id: number, occurred_at: string, duration_bucket: SeizureRow["duration_bucket"] = "1-2 min"): SeizureRow {
  return {
    id,
    occurred_at,
    duration_bucket,
    duration_minutes: null,
    seizure_type: "generalizada",
    signs_json: '["Salivação / espuma"]',
    triggers_json: "[]",
    pre_ictal: "",
    post_ictal: "",
    recovery_minutes: null,
    rescue_given: 0,
    rescue_details: "",
    video_url: "",
    notes: "",
    recorded_by_id: 1,
    recorded_by_name: "Matheus",
    created_at: "2026-12-29T00:00:00Z",
    updated_at: "2026-12-29T00:00:00Z",
  };
}

describe("clinicalMath", () => {
  it("parses local datetime strings in BRT (-03:00)", () => {
    const localTs = parseClinicalTimestamp("2026-12-29T14:00");
    const utcTs = parseClinicalTimestamp("2026-12-29T17:00:00Z");
    expect(localTs).toBe(utcTs);
  });

  it("formats epoch ms as BRT datetime prefix", () => {
    const utcMs = new Date("2026-12-29T17:30:00Z").getTime();
    expect(toBrtDateTimePrefix(utcMs)).toBe("2026-12-29T14:30");
  });

  it("computes days without seizure accurately in BRT", () => {
    const nowMs = new Date("2026-12-29T17:00:00Z").getTime(); // 14:00 BRT
    expect(computeDaysWithoutSeizure("2026-12-29T13:00", nowMs)).toBe(0);
    expect(computeDaysWithoutSeizure("2026-12-27T14:00", nowMs)).toBe(2);
    expect(computeDaysWithoutSeizure(null, nowMs)).toBeNull();
  });

  it("detects cluster24h across pagination boundaries using neighborTimestamps", () => {
    const row = makeRow(30, "2026-12-28T10:00");
    const withoutNeighbor = enrichSeizures([row]);
    expect(withoutNeighbor[0].alerts.cluster24h).toBe(false);

    const neighborTs = parseClinicalTimestamp("2026-12-27T18:00"); // 16h earlier
    const withNeighbor = enrichSeizures([row], [neighborTs]);
    expect(withNeighbor[0].alerts.cluster24h).toBe(true);
  });

  it("marks prolonged seizures when duration > 5 min", () => {
    const bucketRow = makeRow(1, "2026-12-29T10:00", "> 5 min");
    const minutesRow = { ...makeRow(2, "2026-12-29T08:00", "2-5 min"), duration_minutes: 6 };
    const shortRow = { ...makeRow(3, "2026-12-20T08:00", "< 1 min"), duration_minutes: 0 };

    const enriched = enrichSeizures([bucketRow, minutesRow, shortRow]);
    expect(enriched[0].alerts.prolonged).toBe(true);
    expect(enriched[1].alerts.prolonged).toBe(true);
    expect(enriched[2].alerts.prolonged).toBe(false);
  });
});
