import { describe, expect, it } from "vitest";
import {
  computeIncrementalDiff,
  extractBaseTablesFromPayload,
  mergeBackupChain,
  verifyBackupBearerToken,
  type BackupTables,
} from "../backup.ts";

function makeSampleTables(): BackupTables {
  return {
    pet_profile: [
      {
        id: 1,
        name: "Maya",
        breed: "Border Collie",
        birth_date: "2024-09-19",
        allergies: "",
        vet_name: "Dr. Giovani",
        vet_phone: "",
        clinic_24h_name: "Hospital Vet",
        clinic_24h_phone: "(14) 3626-5287",
        rescue_protocol: "Diazepam retal",
        notes: "",
        updated_at: "2026-12-23T19:39:00.350Z",
      },
    ],
    users: [
      {
        id: 1,
        name: "Matheus",
        pin_hash: "a".repeat(64),
        pin_salt: "b".repeat(32),
        role: "admin",
        active: 1,
        created_at: "2026-12-23T16:56:00.985Z",
      },
    ],
    medications: [
      {
        id: 1,
        name: "Levetiracetam",
        dosage: "500mg",
        schedule_text: "12/12h",
        notes: "",
        active: 1,
        started_at: "2026-12-23",
        ended_at: null,
        created_at: "2026-12-23T19:28:04.661Z",
        reminder_times_json: '["07:00","19:00"]',
      },
    ],
    medication_changes: [
      {
        id: 1,
        medication_id: 1,
        medication_name: "Levetiracetam",
        change_type: "inicio",
        previous_dosage: "",
        new_dosage: "500mg",
        reason: "Início",
        changed_at: "2026-12-23",
        recorded_by_id: 1,
        recorded_by_name: "Matheus",
        created_at: "2026-12-23T19:28:04.793Z",
      },
    ],
    weight_logs: [],
    seizures: [
      {
        id: 1,
        occurred_at: "2026-12-22T20:40",
        duration_bucket: "2-5 min",
        duration_minutes: null,
        seizure_type: "generalizada",
        signs_json: '["Salivação / espuma"]',
        triggers_json: '["Dormindo"]',
        pre_ictal: "",
        post_ictal: "",
        recovery_minutes: null,
        rescue_given: 1,
        rescue_details: "Diazepam",
        video_url: "",
        notes: "",
        recorded_by_id: 1,
        recorded_by_name: "Matheus",
        created_at: "2026-12-23T19:40:43.085Z",
        updated_at: "2026-12-23T19:40:43.085Z",
      },
    ],
    exams_appointments: [],
    vet_share_links: [],
  };
}

describe("backup utilities", () => {
  it("verifies backup bearer tokens safely", async () => {
    const token = "a".repeat(48);
    expect(await verifyBackupBearerToken(`Bearer ${token}`, token)).toBe("ok");
    expect(await verifyBackupBearerToken("Bearer wrong", token)).toBe("unauthorized");
    expect(await verifyBackupBearerToken(undefined, token)).toBe("unauthorized");
    expect(await verifyBackupBearerToken(`Bearer ${token}`, "short")).toBe("unconfigured");
  });

  it("computes incremental diffs and reconstructs exact state via mergeBackupChain", () => {
    const day0 = makeSampleTables();
    const day1: BackupTables = {
      ...day0,
      medications: [
        { ...day0.medications[0], dosage: "750mg" },
        {
          id: 2,
          name: "Brometo de Potássio",
          dosage: "200mg",
          schedule_text: "19h",
          notes: "",
          active: 1,
          started_at: "2026-12-31",
          ended_at: null,
          created_at: "2026-12-31T01:00:00.000Z",
          reminder_times_json: '["19:00"]',
        },
      ],
      seizures: [],
    };

    const { changes, totalChanges } = computeIncrementalDiff(day0, day1);
    expect(totalChanges).toBe(3);
    expect(changes.medications.added).toHaveLength(1);
    expect(changes.medications.updated).toHaveLength(1);
    expect(changes.seizures.deletedIds).toEqual([1]);

    const rebuilt = mergeBackupChain(
      { backupType: "full", tables: day0 },
      [
        {
          backupType: "incremental",
          backupDateBrt: "2026-12-31",
          exportedAt: "2026-12-31T06:00:00.000Z",
          changes,
        },
      ]
    );

    expect(rebuilt.medications).toHaveLength(2);
    expect(rebuilt.medications[0].dosage).toBe("750mg");
    expect(rebuilt.medications[1].name).toBe("Brometo de Potássio");
    expect(rebuilt.seizures).toEqual([]);
  });

  it("accepts legacy /api/admin/export payload format cleanly", () => {
    const tables = makeSampleTables();
    const legacy = {
      exportedAt: "2026-12-29T00:00:00.000Z",
      profile: tables.pet_profile[0],
      users: [{ id: 1, name: "Matheus", role: "admin", active: 1, created_at: "2026-12-23T16:56:00.985Z" }],
      weights: [],
      medications: tables.medications,
      medicationChanges: tables.medication_changes,
      seizures: tables.seizures,
      exams: [],
    };

    const extracted = extractBaseTablesFromPayload(legacy);
    expect(extracted.pet_profile[0].name).toBe("Maya");
    expect(extracted.medications).toHaveLength(1);
    expect(extracted.seizures).toHaveLength(1);
  });
});
