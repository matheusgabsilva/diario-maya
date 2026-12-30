#!/usr/bin/env node
/**
 * Reconstrói um backup do Diário da Maya (FULL + 0 ou mais arquivos incrementais)
 * e gera um arquivo .sql pronto para restaurar no Cloudflare D1 (e opcionalmente um JSON unificado).
 *
 * Uso:
 *   node scripts/restore-backup.mjs backup-maya-2026-12-30-full.json \
 *     backup-maya-2026-12-31-incremental.json \
 *     --out restore.sql \
 *     --json-out merged-full.json
 *
 * Depois aplique no D1 com:
 *   npx wrangler d1 execute diario-maya-db --remote --file restore.sql
 */

import fs from "node:fs";
import path from "node:path";

const TABLES = [
  "pet_profile",
  "users",
  "medications",
  "medication_changes",
  "weight_logs",
  "seizures",
  "exams_appointments",
  "vet_share_links",
];

function sqlValue(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
  return `'${String(val).replace(/'/g, "''")}'`;
}

function normalizeFullPayload(raw) {
  if (raw && typeof raw === "object" && raw.tables && typeof raw.tables === "object") {
    return raw.tables;
  }
  if (raw && typeof raw === "object" && ("profile" in raw || "seizures" in raw || "medications" in raw)) {
    return {
      pet_profile: raw.profile ? [raw.profile] : [],
      users: Array.isArray(raw.users) ? raw.users : [],
      medications: Array.isArray(raw.medications) ? raw.medications : [],
      medication_changes: Array.isArray(raw.medicationChanges) ? raw.medicationChanges : [],
      weight_logs: Array.isArray(raw.weights) ? raw.weights : [],
      seizures: Array.isArray(raw.seizures) ? raw.seizures : [],
      exams_appointments: Array.isArray(raw.exams) ? raw.exams : [],
      vet_share_links: [],
    };
  }
  throw new Error("Arquivo base não é um backup FULL válido do Diário da Maya.");
}

export function mergeBackupFiles(fullRaw, incrementalRaws = []) {
  const baseTables = normalizeFullPayload(fullRaw);
  const state = {};
  for (const t of TABLES) {
    state[t] = new Map();
    for (const row of baseTables[t] ?? []) {
      state[t].set(Number(row.id), { ...row });
    }
  }

  const sortedIncs = [...incrementalRaws].sort((a, b) =>
    String(a.exportedAt ?? a.backupDateBrt ?? "").localeCompare(
      String(b.exportedAt ?? b.backupDateBrt ?? "")
    )
  );

  for (const inc of sortedIncs) {
    if (!inc || inc.backupType !== "incremental" || !inc.changes) {
      throw new Error("Um dos arquivos incrementais informados é inválido.");
    }
    for (const t of TABLES) {
      const diff = inc.changes[t];
      if (!diff) continue;
      for (const id of diff.deletedIds ?? []) state[t].delete(Number(id));
      for (const row of diff.added ?? []) state[t].set(Number(row.id), { ...row });
      for (const row of diff.updated ?? []) state[t].set(Number(row.id), { ...row });
    }
  }

  const merged = {};
  for (const t of TABLES) {
    merged[t] = Array.from(state[t].entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, row]) => row);
  }
  return merged;
}

export function buildRestoreSql(tables) {
  const users = tables.users ?? [];
  const hasCompleteUsers =
    users.length > 0 &&
    users.every((u) => Boolean(u.pin_hash && u.pin_salt)) &&
    users.some((u) => u.role === "admin" && Number(u.active) === 1);

  const validUserIds = new Set(users.map((u) => Number(u.id)));
  const validMedIds = new Set((tables.medications ?? []).map((m) => Number(m.id)));

  const lines = [
    "-- Restauração gerada por scripts/restore-backup.mjs",
    `-- Gerado em: ${new Date().toISOString()}`,
    `-- Usuários com PIN incluídos: ${hasCompleteUsers ? "SIM" : "NÃO (tabela users atual será preservada)"}`,
    "PRAGMA foreign_keys = OFF;",
    "",
    "DELETE FROM medication_changes;",
    "DELETE FROM weight_logs;",
    "DELETE FROM seizures;",
    "DELETE FROM exams_appointments;",
    "DELETE FROM medications;",
    "DELETE FROM pet_profile;",
  ];

  if (hasCompleteUsers) {
    lines.push(
      "UPDATE medication_import_batches SET recorded_by_id = NULL;",
      "UPDATE vet_share_links SET created_by_id = NULL;",
      "DELETE FROM users;",
      ""
    );
    for (const u of users) {
      lines.push(
        `INSERT INTO users (id, name, pin_hash, pin_salt, role, active, created_at) VALUES (${[
          u.id,
          u.name,
          u.pin_hash,
          u.pin_salt,
          u.role,
          u.active,
          u.created_at ?? new Date().toISOString(),
        ]
          .map(sqlValue)
          .join(", ")});`
      );
    }
  }

  lines.push("");
  const profile = (tables.pet_profile ?? [])[0];
  if (profile) {
    lines.push(
      `INSERT INTO pet_profile (id, name, breed, birth_date, allergies, vet_name, vet_phone, clinic_24h_name, clinic_24h_phone, rescue_protocol, notes, updated_at) VALUES (${[
        1,
        profile.name ?? "Maya",
        profile.breed ?? "",
        profile.birth_date ?? "",
        profile.allergies ?? "",
        profile.vet_name ?? "",
        profile.vet_phone ?? "",
        profile.clinic_24h_name ?? "",
        profile.clinic_24h_phone ?? "",
        profile.rescue_protocol ?? "",
        profile.notes ?? "",
        profile.updated_at ?? new Date().toISOString(),
      ]
        .map(sqlValue)
        .join(", ")});`
    );
  } else {
    lines.push("INSERT OR IGNORE INTO pet_profile (id, name) VALUES (1, 'Maya');");
  }

  lines.push("");
  for (const m of tables.medications ?? []) {
    lines.push(
      `INSERT INTO medications (id, name, dosage, schedule_text, notes, active, started_at, ended_at, created_at, reminder_times_json) VALUES (${[
        m.id,
        m.name,
        m.dosage,
        m.schedule_text ?? "",
        m.notes ?? "",
        m.active ?? 1,
        m.started_at,
        m.ended_at ?? null,
        m.created_at ?? new Date().toISOString(),
        m.reminder_times_json ?? "[]",
      ]
        .map(sqlValue)
        .join(", ")});`
    );
  }

  lines.push("");
  for (const ch of tables.medication_changes ?? []) {
    const medId = ch.medication_id && validMedIds.has(Number(ch.medication_id)) ? ch.medication_id : null;
    const recId =
      hasCompleteUsers && ch.recorded_by_id && validUserIds.has(Number(ch.recorded_by_id))
        ? ch.recorded_by_id
        : null;
    lines.push(
      `INSERT INTO medication_changes (id, medication_id, medication_name, change_type, previous_dosage, new_dosage, reason, changed_at, recorded_by_id, recorded_by_name, created_at) VALUES (${[
        ch.id,
        medId,
        ch.medication_name,
        ch.change_type,
        ch.previous_dosage ?? "",
        ch.new_dosage ?? "",
        ch.reason ?? "",
        ch.changed_at,
        recId,
        ch.recorded_by_name,
        ch.created_at ?? new Date().toISOString(),
      ]
        .map(sqlValue)
        .join(", ")});`
    );
  }

  lines.push("");
  for (const w of tables.weight_logs ?? []) {
    const recId =
      hasCompleteUsers && w.recorded_by_id && validUserIds.has(Number(w.recorded_by_id))
        ? w.recorded_by_id
        : null;
    lines.push(
      `INSERT INTO weight_logs (id, weight_kg, measured_at, notes, recorded_by_id, recorded_by_name, created_at) VALUES (${[
        w.id,
        w.weight_kg,
        w.measured_at,
        w.notes ?? "",
        recId,
        w.recorded_by_name,
        w.created_at ?? new Date().toISOString(),
      ]
        .map(sqlValue)
        .join(", ")});`
    );
  }

  lines.push("");
  for (const s of tables.seizures ?? []) {
    const recId =
      hasCompleteUsers && s.recorded_by_id && validUserIds.has(Number(s.recorded_by_id))
        ? s.recorded_by_id
        : null;
    lines.push(
      `INSERT INTO seizures (id, occurred_at, duration_bucket, duration_minutes, seizure_type, signs_json, triggers_json, pre_ictal, post_ictal, recovery_minutes, rescue_given, rescue_details, video_url, notes, recorded_by_id, recorded_by_name, created_at, updated_at) VALUES (${[
        s.id,
        s.occurred_at,
        s.duration_bucket,
        s.duration_minutes ?? null,
        s.seizure_type,
        s.signs_json ?? "[]",
        s.triggers_json ?? "[]",
        s.pre_ictal ?? "",
        s.post_ictal ?? "",
        s.recovery_minutes ?? null,
        s.rescue_given ?? 0,
        s.rescue_details ?? "",
        s.video_url ?? "",
        s.notes ?? "",
        recId,
        s.recorded_by_name,
        s.created_at ?? new Date().toISOString(),
        s.updated_at ?? new Date().toISOString(),
      ]
        .map(sqlValue)
        .join(", ")});`
    );
  }

  lines.push("");
  for (const ex of tables.exams_appointments ?? []) {
    const recId =
      hasCompleteUsers && ex.recorded_by_id && validUserIds.has(Number(ex.recorded_by_id))
        ? ex.recorded_by_id
        : null;
    lines.push(
      `INSERT INTO exams_appointments (id, event_date, kind, title, vet_notes, file_url, recorded_by_id, recorded_by_name, created_at) VALUES (${[
        ex.id,
        ex.event_date,
        ex.kind,
        ex.title,
        ex.vet_notes ?? "",
        ex.file_url ?? "",
        recId,
        ex.recorded_by_name,
        ex.created_at ?? new Date().toISOString(),
      ]
        .map(sqlValue)
        .join(", ")});`
    );
  }

  lines.push("", "PRAGMA foreign_keys = ON;", "");
  return { sql: lines.join("\n"), hasCompleteUsers };
}

function main() {
  const args = process.argv.slice(2);
  let outSqlPath = "restore.sql";
  let outJsonPath = "";
  const inputFiles = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out" && args[i + 1]) {
      outSqlPath = args[++i];
    } else if (args[i] === "--json-out" && args[i + 1]) {
      outJsonPath = args[++i];
    } else if (args[i] === "--help" || args[i] === "-h") {
      console.log(
        "Uso: node scripts/restore-backup.mjs <full.json> [incremental-1.json ...] [--out restore.sql] [--json-out merged.json]"
      );
      process.exit(0);
    } else {
      inputFiles.push(args[i]);
    }
  }

  if (inputFiles.length === 0) {
    console.error("Informe ao menos o arquivo FULL (.json). Use --help para ver o exemplo.");
    process.exit(1);
  }

  const payloads = inputFiles.map((file) => ({
    file,
    data: JSON.parse(fs.readFileSync(path.resolve(file), "utf8")),
  }));

  const fullEntry = payloads.find((p) => p.data.backupType !== "incremental");
  if (!fullEntry) {
    console.error("Nenhum arquivo FULL encontrado entre os arquivos informados.");
    process.exit(1);
  }
  const incEntries = payloads.filter((p) => p.data.backupType === "incremental").map((p) => p.data);

  const mergedTables = mergeBackupFiles(fullEntry.data, incEntries);
  const { sql, hasCompleteUsers } = buildRestoreSql(mergedTables);

  fs.writeFileSync(path.resolve(outSqlPath), sql, "utf8");
  console.log(`SQL de restauração gerado em: ${outSqlPath}`);
  console.log(
    `Resumo: perfil=${mergedTables.pet_profile.length}, usuarios=${mergedTables.users.length} (PINs: ${hasCompleteUsers ? "sim" : "não"}), crises=${mergedTables.seizures.length}, medicacoes=${mergedTables.medications.length}, ajustes=${mergedTables.medication_changes.length}, pesos=${mergedTables.weight_logs.length}, exames=${mergedTables.exams_appointments.length}`
  );
  console.log(`Incrementais aplicados: ${incEntries.length}`);

  if (outJsonPath) {
    const consolidated = {
      backupType: "full",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      includesPinHashes: hasCompleteUsers,
      database: { name: "diario-maya-db" },
      tables: mergedTables,
    };
    fs.writeFileSync(path.resolve(outJsonPath), JSON.stringify(consolidated, null, 2), "utf8");
    console.log(`Backup JSON consolidado salvo em: ${outJsonPath}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
