import { describe, expect, it } from "vitest";
import { SEIZURE_TYPE_DESCRIPTIONS, SEIZURE_TYPE_LABELS } from "../format.ts";
import { buildMonthlyChart, computeSeizurePatterns } from "../patterns.ts";
import { buildMedicationIcs, parseReminderTimesInput } from "../reminders.ts";
import type { Medication, MedicationChange, Seizure, SeizureType } from "../../types.ts";

function makeSeizure(id: number, occurred_at: string, triggers: string[] = []): Seizure {
  return {
    id,
    occurred_at,
    duration_bucket: "1-2 min",
    duration_minutes: 1.5,
    seizure_type: "generalizada",
    signs: [],
    triggers,
    pre_ictal: "",
    post_ictal: "",
    recovery_minutes: null,
    rescue_given: false,
    rescue_details: "",
    video_url: "",
    notes: "",
    recorded_by_id: 1,
    recorded_by_name: "Matheus",
    created_at: "2026-12-29T00:00:00Z",
    updated_at: "2026-12-29T00:00:00Z",
    alerts: { cluster24h: false, prolonged: false },
  };
}

describe("patterns and reminders", () => {
  it("crosses monthly seizures with medication changes", () => {
    const seizures = [
      makeSeizure(1, "2026-11-10T03:00", ["Dormindo"]),
      makeSeizure(2, "2026-12-05T14:30", ["Barulho / fogos", "Dormindo"]),
    ];
    const changes: MedicationChange[] = [
      {
        id: 1,
        medication_id: 1,
        medication_name: "Fenobarbital",
        change_type: "aumento",
        previous_dosage: "50 mg",
        new_dosage: "75 mg",
        reason: "Ajuste",
        changed_at: "2026-12-01",
        recorded_by_name: "Matheus",
      },
    ];

    const chart = buildMonthlyChart(seizures, changes);
    expect(chart).toHaveLength(2);
    expect(chart[0].key).toBe("2026-11");
    expect(chart[0].changes).toHaveLength(0);
    expect(chart[1].key).toBe("2026-12");
    expect(chart[1].changes).toHaveLength(1);
  });

  it("computes top triggers and time-of-day distribution", () => {
    const seizures = [
      makeSeizure(1, "2026-12-01T02:00", ["Dormindo"]),
      makeSeizure(2, "2026-12-02T09:00", ["Dormindo", "Calor excessivo"]),
      makeSeizure(3, "2026-12-03T15:00", ["Barulho / fogos"]),
      makeSeizure(4, "2026-12-04T21:00", ["Dormindo"]),
    ];

    const patterns = computeSeizurePatterns(seizures);
    expect(patterns.topTriggers[0]).toEqual({ name: "Dormindo", count: 3 });
    expect(patterns.timeOfDay.map((p) => p.count)).toEqual([1, 1, 1, 1]);
    expect(patterns.timeOfDay.map((p) => p.pct)).toEqual([25, 25, 25, 25]);
  });

  it("parses and deduplicates HH:MM reminder times", () => {
    expect(parseReminderTimesInput("8:00, 20:00 e 08:00; 25:99")).toEqual(["08:00", "20:00"]);
  });

  it("generates valid recurring ICS calendar events for active medications", () => {
    const meds: Medication[] = [
      {
        id: 1,
        name: "Fenobarbital",
        dosage: "50 mg",
        schedule_text: "12/12h",
        reminder_times: ["08:00", "20:00"],
        notes: "",
        active: 1,
        started_at: "2026-12-01",
        ended_at: null,
      },
    ];
    const ics = buildMedicationIcs("Maya", meds);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:Medicação Maya: Fenobarbital (50 mg)");
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).toContain("TRIGGER:-PT5M");
  });

  it("provides a plain-language description for every seizure type", () => {
    const types = Object.keys(SEIZURE_TYPE_LABELS) as SeizureType[];
    for (const type of types) {
      expect(SEIZURE_TYPE_DESCRIPTIONS[type].trim().length).toBeGreaterThan(20);
    }
  });
});
