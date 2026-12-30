import { z } from "zod";
import { sha256Hex, timingSafeEqualBytes } from "./crypto.ts";

export const BACKUP_SCHEMA_VERSION = 1;

export const RESTORABLE_TABLE_NAMES = [
  "pet_profile",
  "users",
  "medications",
  "medication_changes",
  "weight_logs",
  "seizures",
  "exams_appointments",
] as const;

export type RestorableTableName = (typeof RESTORABLE_TABLE_NAMES)[number];

export const ALL_BACKUP_TABLE_NAMES = [
  ...RESTORABLE_TABLE_NAMES,
  "vet_share_links",
] as const;

export type BackupTableName = (typeof ALL_BACKUP_TABLE_NAMES)[number];

const userRowSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(80),
  pin_hash: z.string().min(16).max(256).optional(),
  pin_salt: z.string().min(8).max(256).optional(),
  role: z.enum(["admin", "family"]),
  active: z.number().int().min(0).max(1),
  created_at: z.string().default(() => new Date().toISOString()),
});

const petProfileRowSchema = z.object({
  id: z.number().int().default(1),
  name: z.string().min(1).max(80).default("Maya"),
  breed: z.string().max(120).default(""),
  birth_date: z.string().max(30).default(""),
  allergies: z.string().max(400).default(""),
  vet_name: z.string().max(120).default(""),
  vet_phone: z.string().max(40).default(""),
  clinic_24h_name: z.string().max(120).default(""),
  clinic_24h_phone: z.string().max(40).default(""),
  rescue_protocol: z.string().max(1500).default(""),
  notes: z.string().max(1500).default(""),
  updated_at: z.string().default(() => new Date().toISOString()),
});

const medicationRowSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(120),
  dosage: z.string().min(1).max(120),
  schedule_text: z.string().max(240).default(""),
  notes: z.string().max(500).default(""),
  active: z.number().int().min(0).max(1).default(1),
  started_at: z.string().min(1).max(40),
  ended_at: z.string().max(40).nullable().optional().default(null),
  created_at: z.string().default(() => new Date().toISOString()),
  reminder_times_json: z.string().default("[]"),
});

const medicationChangeRowSchema = z.object({
  id: z.number().int().positive(),
  medication_id: z.number().int().positive().nullable(),
  medication_name: z.string().min(1).max(120),
  change_type: z.enum(["inicio", "aumento", "reducao", "troca", "suspensao", "ajuste"]),
  previous_dosage: z.string().max(120).default(""),
  new_dosage: z.string().max(120).default(""),
  reason: z.string().max(400).default(""),
  changed_at: z.string().min(1).max(40),
  recorded_by_id: z.number().int().positive().nullable().optional().default(null),
  recorded_by_name: z.string().min(1).max(80),
  created_at: z.string().default(() => new Date().toISOString()),
});

const weightLogRowSchema = z.object({
  id: z.number().int().positive(),
  weight_kg: z.number().positive().max(300),
  measured_at: z.string().min(1).max(40),
  notes: z.string().max(400).default(""),
  recorded_by_id: z.number().int().positive().nullable().optional().default(null),
  recorded_by_name: z.string().min(1).max(80),
  created_at: z.string().default(() => new Date().toISOString()),
});

const seizureRowSchema = z.object({
  id: z.number().int().positive(),
  occurred_at: z.string().min(1).max(40),
  duration_bucket: z.enum(["< 1 min", "1-2 min", "2-5 min", "> 5 min"]),
  duration_minutes: z.number().min(0).max(600).nullable().optional().default(null),
  seizure_type: z.enum(["generalizada", "focal", "atipica"]),
  signs_json: z.string().default("[]"),
  triggers_json: z.string().default("[]"),
  pre_ictal: z.string().max(600).default(""),
  post_ictal: z.string().max(600).default(""),
  recovery_minutes: z.number().int().min(0).max(1440).nullable().optional().default(null),
  rescue_given: z.number().int().min(0).max(1).default(0),
  rescue_details: z.string().max(400).default(""),
  video_url: z.string().max(600).default(""),
  notes: z.string().max(2500).default(""),
  recorded_by_id: z.number().int().positive().nullable().optional().default(null),
  recorded_by_name: z.string().min(1).max(80),
  created_at: z.string().default(() => new Date().toISOString()),
  updated_at: z.string().default(() => new Date().toISOString()),
});

const examRowSchema = z.object({
  id: z.number().int().positive(),
  event_date: z.string().min(1).max(40),
  kind: z.enum(["consulta", "exame_sangue", "dosagem_serica", "imagem", "outro"]),
  title: z.string().min(1).max(160),
  vet_notes: z.string().max(1500).default(""),
  file_url: z.string().max(600).default(""),
  recorded_by_id: z.number().int().positive().nullable().optional().default(null),
  recorded_by_name: z.string().min(1).max(80),
  created_at: z.string().default(() => new Date().toISOString()),
});

const vetShareAuditRowSchema = z.object({
  id: z.number().int().positive(),
  label: z.string().max(120).default(""),
  period_from: z.string().max(40).default(""),
  period_to: z.string().max(40).default(""),
  include_weights: z.number().int().min(0).max(1).default(1),
  include_exams: z.number().int().min(0).max(1).default(1),
  expires_at: z.string().max(60),
  created_by_id: z.number().int().positive().nullable().optional().default(null),
  created_by_name: z.string().min(1).max(80),
  created_at: z.string().default(() => new Date().toISOString()),
});

export const backupTablesSchema = z.object({
  pet_profile: z.array(petProfileRowSchema).max(5).default([]),
  users: z.array(userRowSchema).max(100).default([]),
  medications: z.array(medicationRowSchema).max(500).default([]),
  medication_changes: z.array(medicationChangeRowSchema).max(2000).default([]),
  weight_logs: z.array(weightLogRowSchema).max(5000).default([]),
  seizures: z.array(seizureRowSchema).max(10000).default([]),
  exams_appointments: z.array(examRowSchema).max(5000).default([]),
  vet_share_links: z.array(vetShareAuditRowSchema).max(500).optional().default([]),
});

export type BackupTables = z.infer<typeof backupTablesSchema>;

export interface FullBackupPayload {
  backupType: "full";
  schemaVersion: number;
  backupDateBrt: string;
  exportedAt: string;
  exportedAtBrt: string;
  includesPinHashes: boolean;
  database: { name: string };
  counts: Record<BackupTableName, number>;
  tables: BackupTables;
}

export interface TableDiff {
  added: Array<Record<string, unknown>>;
  updated: Array<Record<string, unknown>>;
  deletedIds: number[];
}

export interface IncrementalBackupPayload {
  backupType: "incremental";
  schemaVersion: number;
  backupDateBrt: string;
  exportedAt: string;
  exportedAtBrt: string;
  baseFullFileName: string;
  previousBackupAt: string;
  totalChanges: number;
  changes: Record<BackupTableName, TableDiff>;
}

const tableDiffSchema = z.object({
  added: z.array(z.record(z.string(), z.unknown())).default([]),
  updated: z.array(z.record(z.string(), z.unknown())).default([]),
  deletedIds: z.array(z.number().int().positive()).default([]),
});

const incrementalFileSchema = z.object({
  backupType: z.literal("incremental"),
  backupDateBrt: z.string().optional(),
  exportedAt: z.string().optional(),
  changes: z.record(z.string(), tableDiffSchema),
});

function formatBrtTimestamp(date: Date): { dateBrt: string; dateTimeBrt: string } {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const dateBrt = `${get("year")}-${get("month")}-${get("day")}`;
  const dateTimeBrt = `${dateBrt} ${get("hour")}:${get("minute")}:${get("second")}`;
  return { dateBrt, dateTimeBrt };
}

export async function verifyBackupBearerToken(
  authHeader: string | undefined,
  expectedToken: string | undefined
): Promise<"ok" | "unconfigured" | "unauthorized"> {
  const expected = expectedToken?.trim();
  if (!expected || expected.length < 24) {
    return "unconfigured";
  }
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return "unauthorized";
  }
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return "unauthorized";

  const [expectedHash, providedHash] = await Promise.all([
    sha256Hex(expected),
    sha256Hex(provided),
  ]);
  const enc = new TextEncoder();
  return timingSafeEqualBytes(enc.encode(expectedHash), enc.encode(providedHash))
    ? "ok"
    : "unauthorized";
}

export async function exportFullBackup(db: D1Database, now = new Date()): Promise<FullBackupPayload> {
  const [
    petProfile,
    users,
    medications,
    medicationChanges,
    weightLogs,
    seizures,
    examsAppointments,
    vetShareLinks,
  ] = await Promise.all([
    db.prepare("SELECT * FROM pet_profile ORDER BY id").all(),
    db
      .prepare("SELECT id, name, pin_hash, pin_salt, role, active, created_at FROM users ORDER BY id")
      .all(),
    db.prepare("SELECT * FROM medications ORDER BY id").all(),
    db.prepare("SELECT * FROM medication_changes ORDER BY id").all(),
    db.prepare("SELECT * FROM weight_logs ORDER BY id").all(),
    db.prepare("SELECT * FROM seizures ORDER BY id").all(),
    db.prepare("SELECT * FROM exams_appointments ORDER BY id").all(),
    db
      .prepare(
        `SELECT id, label, period_from, period_to, include_weights, include_exams,
                expires_at, created_by_id, created_by_name, created_at
         FROM vet_share_links ORDER BY id`
      )
      .all(),
  ]);

  const tables = backupTablesSchema.parse({
    pet_profile: petProfile.results,
    users: users.results,
    medications: medications.results,
    medication_changes: medicationChanges.results,
    weight_logs: weightLogs.results,
    seizures: seizures.results,
    exams_appointments: examsAppointments.results,
    vet_share_links: vetShareLinks.results,
  });

  const { dateBrt, dateTimeBrt } = formatBrtTimestamp(now);
  const counts: Record<BackupTableName, number> = {
    pet_profile: tables.pet_profile.length,
    users: tables.users.length,
    medications: tables.medications.length,
    medication_changes: tables.medication_changes.length,
    weight_logs: tables.weight_logs.length,
    seizures: tables.seizures.length,
    exams_appointments: tables.exams_appointments.length,
    vet_share_links: tables.vet_share_links.length,
  };

  return {
    backupType: "full",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    backupDateBrt: dateBrt,
    exportedAt: now.toISOString(),
    exportedAtBrt: dateTimeBrt,
    includesPinHashes: true,
    database: { name: "diario-maya-db" },
    counts,
    tables,
  };
}

function stableRowKey(row: Record<string, unknown>): string {
  const keys = Object.keys(row).sort();
  const normalized: Record<string, unknown> = {};
  for (const k of keys) normalized[k] = row[k];
  return JSON.stringify(normalized);
}

export function computeIncrementalDiff(
  previousTables: BackupTables,
  currentTables: BackupTables
): { changes: Record<BackupTableName, TableDiff>; totalChanges: number } {
  const changes = {} as Record<BackupTableName, TableDiff>;
  let totalChanges = 0;

  for (const table of ALL_BACKUP_TABLE_NAMES) {
    const prevRows = (previousTables[table] ?? []) as Array<Record<string, unknown>>;
    const currRows = (currentTables[table] ?? []) as Array<Record<string, unknown>>;

    const prevMap = new Map<number, Record<string, unknown>>();
    for (const row of prevRows) prevMap.set(Number(row.id), row);

    const currMap = new Map<number, Record<string, unknown>>();
    for (const row of currRows) currMap.set(Number(row.id), row);

    const added: Array<Record<string, unknown>> = [];
    const updated: Array<Record<string, unknown>> = [];
    const deletedIds: number[] = [];

    for (const [id, row] of currMap.entries()) {
      const prev = prevMap.get(id);
      if (!prev) {
        added.push(row);
      } else if (stableRowKey(prev) !== stableRowKey(row)) {
        updated.push(row);
      }
    }

    for (const id of prevMap.keys()) {
      if (!currMap.has(id)) {
        deletedIds.push(id);
      }
    }

    deletedIds.sort((a, b) => a - b);
    totalChanges += added.length + updated.length + deletedIds.length;
    changes[table] = { added, updated, deletedIds };
  }

  return { changes, totalChanges };
}

export function extractBaseTablesFromPayload(raw: unknown): BackupTables {
  if (!raw || typeof raw !== "object") {
    throw new Error("Arquivo de backup inválido: esperado um objeto JSON.");
  }

  const obj = raw as Record<string, unknown>;

  // Formato v1 (tables: { ... })
  if (obj.tables && typeof obj.tables === "object") {
    const parsed = backupTablesSchema.safeParse(obj.tables);
    if (!parsed.success) {
      throw new Error(`Backup v1 inválido: ${parsed.error.issues[0]?.message ?? "estrutura incorreta"}`);
    }
    return parsed.data;
  }

  // Formato legado (/api/admin/export anterior)
  if ("profile" in obj || "seizures" in obj || "medications" in obj) {
    const legacyProfile = obj.profile && typeof obj.profile === "object" ? [obj.profile] : [];
    const parsed = backupTablesSchema.safeParse({
      pet_profile: legacyProfile,
      users: Array.isArray(obj.users) ? obj.users : [],
      medications: Array.isArray(obj.medications) ? obj.medications : [],
      medication_changes: Array.isArray(obj.medicationChanges) ? obj.medicationChanges : [],
      weight_logs: Array.isArray(obj.weights) ? obj.weights : [],
      seizures: Array.isArray(obj.seizures) ? obj.seizures : [],
      exams_appointments: Array.isArray(obj.exams) ? obj.exams : [],
      vet_share_links: [],
    });
    if (!parsed.success) {
      throw new Error(`Backup legado inválido: ${parsed.error.issues[0]?.message ?? "estrutura incorreta"}`);
    }
    return parsed.data;
  }

  throw new Error("Arquivo JSON não parece ser um backup válido do Diário da Maya.");
}

export function mergeBackupChain(fullPayload: unknown, incrementals: unknown[] = []): BackupTables {
  const base = extractBaseTablesFromPayload(fullPayload);
  const working: Record<BackupTableName, Map<number, Record<string, unknown>>> = {
    pet_profile: new Map(),
    users: new Map(),
    medications: new Map(),
    medication_changes: new Map(),
    weight_logs: new Map(),
    seizures: new Map(),
    exams_appointments: new Map(),
    vet_share_links: new Map(),
  };

  for (const table of ALL_BACKUP_TABLE_NAMES) {
    for (const row of base[table] as Array<Record<string, unknown>>) {
      working[table].set(Number(row.id), { ...row });
    }
  }

  const parsedIncs = incrementals.map((inc) => {
    const res = incrementalFileSchema.safeParse(inc);
    if (!res.success) {
      throw new Error(`Arquivo incremental inválido: ${res.error.issues[0]?.message ?? "estrutura incorreta"}`);
    }
    return res.data;
  });

  parsedIncs.sort((a, b) =>
    (a.exportedAt ?? a.backupDateBrt ?? "").localeCompare(b.exportedAt ?? b.backupDateBrt ?? "")
  );

  for (const inc of parsedIncs) {
    for (const table of ALL_BACKUP_TABLE_NAMES) {
      const diff = inc.changes[table];
      if (!diff) continue;
      for (const delId of diff.deletedIds) {
        working[table].delete(delId);
      }
      for (const row of diff.added) {
        working[table].set(Number(row.id), { ...row });
      }
      for (const row of diff.updated) {
        working[table].set(Number(row.id), { ...row });
      }
    }
  }

  const mergedRaw: Record<string, unknown[]> = {};
  for (const table of ALL_BACKUP_TABLE_NAMES) {
    mergedRaw[table] = Array.from(working[table].entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, row]) => row);
  }

  return backupTablesSchema.parse(mergedRaw);
}

export interface RestoreSummary {
  restoredUsersWithPins: boolean;
  counts: Record<RestorableTableName, number>;
}

export async function restoreBackupToD1(
  db: D1Database,
  tables: BackupTables
): Promise<RestoreSummary> {
  const canRestoreUsers =
    tables.users.length > 0 &&
    tables.users.every((u) => Boolean(u.pin_hash && u.pin_salt)) &&
    tables.users.some((u) => u.role === "admin" && u.active === 1);

  const existingUsersRes = canRestoreUsers
    ? null
    : await db.prepare("SELECT id FROM users").all<{ id: number }>();

  const validUserIds = new Set<number>(
    canRestoreUsers
      ? tables.users.map((u) => u.id)
      : (existingUsersRes?.results ?? []).map((u) => u.id)
  );
  const validMedIds = new Set<number>(tables.medications.map((m) => m.id));

  const statements: D1PreparedStatement[] = [
    db.prepare("DELETE FROM medication_changes"),
    db.prepare("DELETE FROM weight_logs"),
    db.prepare("DELETE FROM seizures"),
    db.prepare("DELETE FROM exams_appointments"),
    db.prepare("DELETE FROM medications"),
    db.prepare("DELETE FROM pet_profile"),
  ];

  if (canRestoreUsers) {
    statements.push(
      db.prepare("UPDATE medication_import_batches SET recorded_by_id = NULL"),
      db.prepare("UPDATE vet_share_links SET created_by_id = NULL"),
      db.prepare("DELETE FROM users")
    );
    for (const u of tables.users) {
      statements.push(
        db
          .prepare(
            `INSERT INTO users (id, name, pin_hash, pin_salt, role, active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(u.id, u.name, u.pin_hash!, u.pin_salt!, u.role, u.active, u.created_at)
      );
    }
  }

  const profile = tables.pet_profile[0];
  if (profile) {
    statements.push(
      db
        .prepare(
          `INSERT INTO pet_profile (
            id, name, breed, birth_date, allergies, vet_name, vet_phone,
            clinic_24h_name, clinic_24h_phone, rescue_protocol, notes, updated_at
          ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          profile.name,
          profile.breed,
          profile.birth_date,
          profile.allergies,
          profile.vet_name,
          profile.vet_phone,
          profile.clinic_24h_name,
          profile.clinic_24h_phone,
          profile.rescue_protocol,
          profile.notes,
          profile.updated_at
        )
    );
  } else {
    statements.push(db.prepare("INSERT OR IGNORE INTO pet_profile (id, name) VALUES (1, 'Maya')"));
  }

  for (const m of tables.medications) {
    statements.push(
      db
        .prepare(
          `INSERT INTO medications (
            id, name, dosage, schedule_text, notes, active, started_at, ended_at, created_at, reminder_times_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          m.id,
          m.name,
          m.dosage,
          m.schedule_text,
          m.notes,
          m.active,
          m.started_at,
          m.ended_at ?? null,
          m.created_at,
          m.reminder_times_json ?? "[]"
        )
    );
  }

  for (const ch of tables.medication_changes) {
    const medId = ch.medication_id && validMedIds.has(ch.medication_id) ? ch.medication_id : null;
    const recId = ch.recorded_by_id && validUserIds.has(ch.recorded_by_id) ? ch.recorded_by_id : null;
    statements.push(
      db
        .prepare(
          `INSERT INTO medication_changes (
            id, medication_id, medication_name, change_type, previous_dosage, new_dosage,
            reason, changed_at, recorded_by_id, recorded_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          ch.id,
          medId,
          ch.medication_name,
          ch.change_type,
          ch.previous_dosage,
          ch.new_dosage,
          ch.reason,
          ch.changed_at,
          recId,
          ch.recorded_by_name,
          ch.created_at
        )
    );
  }

  for (const w of tables.weight_logs) {
    const recId = w.recorded_by_id && validUserIds.has(w.recorded_by_id) ? w.recorded_by_id : null;
    statements.push(
      db
        .prepare(
          `INSERT INTO weight_logs (id, weight_kg, measured_at, notes, recorded_by_id, recorded_by_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(w.id, w.weight_kg, w.measured_at, w.notes, recId, w.recorded_by_name, w.created_at)
    );
  }

  for (const s of tables.seizures) {
    const recId = s.recorded_by_id && validUserIds.has(s.recorded_by_id) ? s.recorded_by_id : null;
    statements.push(
      db
        .prepare(
          `INSERT INTO seizures (
            id, occurred_at, duration_bucket, duration_minutes, seizure_type,
            signs_json, triggers_json, pre_ictal, post_ictal, recovery_minutes,
            rescue_given, rescue_details, video_url, notes,
            recorded_by_id, recorded_by_name, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          s.id,
          s.occurred_at,
          s.duration_bucket,
          s.duration_minutes ?? null,
          s.seizure_type,
          s.signs_json,
          s.triggers_json,
          s.pre_ictal,
          s.post_ictal,
          s.recovery_minutes ?? null,
          s.rescue_given,
          s.rescue_details,
          s.video_url,
          s.notes,
          recId,
          s.recorded_by_name,
          s.created_at,
          s.updated_at
        )
    );
  }

  for (const ex of tables.exams_appointments) {
    const recId = ex.recorded_by_id && validUserIds.has(ex.recorded_by_id) ? ex.recorded_by_id : null;
    statements.push(
      db
        .prepare(
          `INSERT INTO exams_appointments (
            id, event_date, kind, title, vet_notes, file_url, recorded_by_id, recorded_by_name, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          ex.id,
          ex.event_date,
          ex.kind,
          ex.title,
          ex.vet_notes,
          ex.file_url,
          recId,
          ex.recorded_by_name,
          ex.created_at
        )
    );
  }

  await db.batch(statements);

  return {
    restoredUsersWithPins: canRestoreUsers,
    counts: {
      pet_profile: profile ? 1 : 0,
      users: canRestoreUsers ? tables.users.length : 0,
      medications: tables.medications.length,
      medication_changes: tables.medication_changes.length,
      weight_logs: tables.weight_logs.length,
      seizures: tables.seizures.length,
      exams_appointments: tables.exams_appointments.length,
    },
  };
}
