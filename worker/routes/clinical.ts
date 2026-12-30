import { Hono } from "hono";
import { requireAuth, type AppEnv } from "../lib/auth.ts";
import { generateShareToken, sha256Hex } from "../lib/crypto.ts";
import { extractMedicationsFromPrescription, GeminiApiError } from "../lib/gemini.ts";
import { buildReportData, mapMedicationRow, type MedicationRow } from "../lib/reportBuilder.ts";
import {
  examInputSchema,
  medicationAdjustSchema,
  medicationBatchSchema,
  medicationInputSchema,
  medicationRemindersSchema,
  seizureInputSchema,
  vetShareCreateSchema,
  weightInputSchema,
} from "../lib/validation.ts";

import {
  computeDaysWithoutSeizure,
  enrichSeizures,
  parseClinicalTimestamp,
  toBrtDateTimePrefix,
  type SeizureRow,
} from "../lib/clinicalMath.ts";

export const clinicalRoutes = new Hono<AppEnv>();
clinicalRoutes.use("*", requireAuth);

const DEFAULT_SEIZURES_LIMIT = 100;
const MAX_SEIZURES_LIMIT = 500;
const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 200;

function parsePagination(
  limitRaw: string | undefined,
  offsetRaw: string | undefined,
  defaultLimit: number,
  maxLimit: number
): { limit: number; offset: number } {
  const parsedLimit = Number(limitRaw);
  const limit = Number.isInteger(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, maxLimit) : defaultLimit;
  const parsedOffset = Number(offsetRaw);
  const offset = Number.isInteger(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;
  return { limit, offset };
}

clinicalRoutes.get("/dashboard", async (c) => {
  const thirtyDaysAgoBrt = toBrtDateTimePrefix(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [profile, medsRes, latestWeight, seizuresRes, count30Res] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM pet_profile WHERE id = 1").first(),
    c.env.DB.prepare("SELECT * FROM medications WHERE active = 1 ORDER BY started_at DESC, id DESC").all<MedicationRow>(),
    c.env.DB.prepare("SELECT * FROM weight_logs ORDER BY measured_at DESC, id DESC LIMIT 1").first(),
    c.env.DB.prepare("SELECT * FROM seizures ORDER BY occurred_at DESC, id DESC LIMIT 31").all<SeizureRow>(),
    c.env.DB.prepare("SELECT COUNT(*) as total FROM seizures WHERE occurred_at >= ?")
      .bind(thirtyDaysAgoBrt)
      .first<{ total: number }>(),
  ]);

  const rows = seizuresRes.results;
  const neighborTs = rows.length > 30 ? [parseClinicalTimestamp(rows[30].occurred_at)] : [];
  const enriched = enrichSeizures(rows.slice(0, 30), neighborTs);
  const latestSeizure = enriched[0] ?? null;
  const daysWithoutSeizure = computeDaysWithoutSeizure(latestSeizure?.occurred_at ?? null);
  const last30DaysCount = count30Res?.total ?? 0;

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentAlerts = enriched.filter(
    (s) => parseClinicalTimestamp(s.occurred_at) >= sevenDaysAgo && (s.alerts.cluster24h || s.alerts.prolonged)
  );

  return c.json({
    profile,
    activeMedications: medsRes.results.map(mapMedicationRow),
    latestWeight,
    daysWithoutSeizure,
    last30DaysCount,
    latestSeizure,
    recentSeizures: enriched.slice(0, 5),
    hasRecentAlert: recentAlerts.length > 0,
    recentAlertReasons: {
      prolonged: recentAlerts.some((s) => s.alerts.prolonged),
      cluster24h: recentAlerts.some((s) => s.alerts.cluster24h),
    },
  });
});

clinicalRoutes.get("/seizures", async (c) => {
  const from = c.req.query("from")?.trim();
  const to = c.req.query("to")?.trim();
  const type = c.req.query("type")?.trim();
  const q = c.req.query("q")?.trim();

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (from) {
    clauses.push("occurred_at >= ?");
    params.push(from);
  }
  if (to) {
    clauses.push("occurred_at <= ?");
    params.push(to.length === 10 ? `${to}T23:59:59` : to);
  }
  if (type && ["generalizada", "focal", "atipica"].includes(type)) {
    clauses.push("seizure_type = ?");
    params.push(type);
  }
  if (q) {
    clauses.push("(pre_ictal LIKE ? OR post_ictal LIKE ? OR notes LIKE ? OR triggers_json LIKE ? OR signs_json LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const { limit, offset } = parsePagination(
    c.req.query("limit"),
    c.req.query("offset"),
    DEFAULT_SEIZURES_LIMIT,
    MAX_SEIZURES_LIMIT
  );

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `SELECT * FROM seizures ${where} ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`;

  const [mainRes, prevNeighbor] = await Promise.all([
    c.env.DB.prepare(sql).bind(...params, limit + 1, offset).all<SeizureRow>(),
    offset > 0
      ? c.env.DB.prepare(`SELECT occurred_at FROM seizures ${where} ORDER BY occurred_at DESC, id DESC LIMIT 1 OFFSET ?`)
          .bind(...params, offset - 1)
          .first<{ occurred_at: string }>()
      : Promise.resolve(null),
  ]);

  const results = mainRes.results;
  const hasMore = results.length > limit;
  const page = hasMore ? results.slice(0, limit) : results;
  const neighborTimestamps: number[] = [];
  if (prevNeighbor?.occurred_at) {
    neighborTimestamps.push(parseClinicalTimestamp(prevNeighbor.occurred_at));
  }
  if (hasMore && results[limit]?.occurred_at) {
    neighborTimestamps.push(parseClinicalTimestamp(results[limit].occurred_at));
  }

  return c.json({
    seizures: enrichSeizures(page, neighborTimestamps),
    pagination: { limit, offset, hasMore },
  });
});

clinicalRoutes.post("/seizures", async (c) => {
  const user = c.get("user");
  const parsed = seizureInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados da crise inválidos." }, 400);
  }

  const d = parsed.data;
  const row = await c.env.DB.prepare(
    `INSERT INTO seizures (
      occurred_at, duration_bucket, duration_minutes, seizure_type,
      signs_json, triggers_json, pre_ictal, post_ictal, recovery_minutes,
      rescue_given, rescue_details, video_url, notes, recorded_by_id, recorded_by_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING *`
  )
    .bind(
      d.occurred_at,
      d.duration_bucket,
      d.duration_minutes ?? null,
      d.seizure_type,
      JSON.stringify(d.signs),
      JSON.stringify(d.triggers),
      d.pre_ictal,
      d.post_ictal,
      d.recovery_minutes ?? null,
      d.rescue_given ? 1 : 0,
      d.rescue_details,
      d.video_url,
      d.notes,
      user.id,
      user.name
    )
    .first<SeizureRow>();

  console.log(JSON.stringify({ event: "seizure_created", seizureId: row?.id, userId: user.id }));
  return c.json({ seizure: row ? enrichSeizures([row])[0] : null }, 201);
});

clinicalRoutes.put("/seizures/:id", async (c) => {
  const user = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT id, recorded_by_id FROM seizures WHERE id = ?")
    .bind(id)
    .first<{ id: number; recorded_by_id: number | null }>();
  if (!existing) return c.json({ error: "Registro não encontrado." }, 404);
  if (user.role !== "admin" && existing.recorded_by_id !== user.id) {
    return c.json({ error: "Apenas quem registrou ou um admin pode editar esta crise." }, 403);
  }

  const parsed = seizureInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados da crise inválidos." }, 400);
  }

  const d = parsed.data;
  const row = await c.env.DB.prepare(
    `UPDATE seizures SET
      occurred_at = ?, duration_bucket = ?, duration_minutes = ?, seizure_type = ?,
      signs_json = ?, triggers_json = ?, pre_ictal = ?, post_ictal = ?, recovery_minutes = ?,
      rescue_given = ?, rescue_details = ?, video_url = ?, notes = ?,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE id = ?
    RETURNING *`
  )
    .bind(
      d.occurred_at,
      d.duration_bucket,
      d.duration_minutes ?? null,
      d.seizure_type,
      JSON.stringify(d.signs),
      JSON.stringify(d.triggers),
      d.pre_ictal,
      d.post_ictal,
      d.recovery_minutes ?? null,
      d.rescue_given ? 1 : 0,
      d.rescue_details,
      d.video_url,
      d.notes,
      id
    )
    .first<SeizureRow>();

  return c.json({ seizure: row ? enrichSeizures([row])[0] : null });
});

clinicalRoutes.delete("/seizures/:id", async (c) => {
  const user = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT id, recorded_by_id FROM seizures WHERE id = ?")
    .bind(id)
    .first<{ id: number; recorded_by_id: number | null }>();
  if (!existing) return c.json({ error: "Registro não encontrado." }, 404);
  if (user.role !== "admin" && existing.recorded_by_id !== user.id) {
    return c.json({ error: "Apenas quem registrou ou um admin pode excluir esta crise." }, 403);
  }

  await c.env.DB.prepare("DELETE FROM seizures WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

clinicalRoutes.get("/medications", async (c) => {
  const { limit, offset } = parsePagination(
    c.req.query("limit"),
    c.req.query("offset"),
    DEFAULT_LIST_LIMIT,
    MAX_LIST_LIMIT
  );
  const [meds, changes] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM medications ORDER BY active DESC, started_at DESC, id DESC").all<MedicationRow>(),
    c.env.DB.prepare("SELECT * FROM medication_changes ORDER BY changed_at DESC, id DESC LIMIT ? OFFSET ?")
      .bind(limit + 1, offset)
      .all(),
  ]);
  const hasMoreChanges = changes.results.length > limit;
  return c.json({
    medications: meds.results.map(mapMedicationRow),
    changes: hasMoreChanges ? changes.results.slice(0, limit) : changes.results,
    pagination: { limit, offset, hasMore: hasMoreChanges },
  });
});

clinicalRoutes.post("/medications", async (c) => {
  const user = c.get("user");
  const parsed = medicationInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;

  try {
    const [insertRes] = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO medications (name, dosage, schedule_text, reminder_times_json, notes, active, started_at)
         VALUES (?, ?, ?, ?, ?, 1, ?) RETURNING *`
      ).bind(d.name, d.dosage, d.schedule_text, JSON.stringify(d.reminder_times), d.notes, d.started_at),
      c.env.DB.prepare(
        `INSERT INTO medication_changes (
          medication_id, medication_name, change_type, previous_dosage, new_dosage, reason, changed_at, recorded_by_id, recorded_by_name
        ) VALUES (last_insert_rowid(), ?, 'inicio', '', ?, ?, ?, ?, ?)`
      ).bind(d.name, d.dosage, d.reason || "Início do protocolo", d.started_at, user.id, user.name),
    ]);

    const rawMed = insertRes.results?.[0] as MedicationRow | undefined;
    const med = rawMed ? mapMedicationRow(rawMed) : null;
    console.log(JSON.stringify({ event: "medication_created", medicationId: med?.id, userId: user.id }));
    return c.json({ medication: med }, 201);
  } catch (err) {
    console.error(JSON.stringify({ event: "medication_create_error", error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: "Não foi possível salvar a medicação. Nenhuma alteração foi gravada." }, 500);
  }
});

clinicalRoutes.post("/medications/batch", async (c) => {
  const user = c.get("user");
  const parsed = medicationBatchSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Lote de medicações inválido." }, 400);
  }
  const { batchId, medications } = parsed.data;

  const existingBatch = await c.env.DB.prepare(
    "SELECT batch_id, medication_count FROM medication_import_batches WHERE batch_id = ?"
  )
    .bind(batchId)
    .first<{ batch_id: string; medication_count: number }>();

  if (existingBatch) {
    return c.json({ ok: true, count: existingBatch.medication_count, duplicated: true });
  }

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      "INSERT INTO medication_import_batches (batch_id, medication_count, recorded_by_id) VALUES (?, ?, ?)"
    ).bind(batchId, medications.length, user.id),
  ];

  for (const d of medications) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO medications (name, dosage, schedule_text, reminder_times_json, notes, active, started_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      ).bind(d.name, d.dosage, d.schedule_text, JSON.stringify(d.reminder_times), d.notes, d.started_at),
      c.env.DB.prepare(
        `INSERT INTO medication_changes (
          medication_id, medication_name, change_type, previous_dosage, new_dosage, reason, changed_at, recorded_by_id, recorded_by_name
        ) VALUES (last_insert_rowid(), ?, 'inicio', '', ?, ?, ?, ?, ?)`
      ).bind(d.name, d.dosage, d.reason || "Importado via leitura de receita (IA)", d.started_at, user.id, user.name)
    );
  }

  try {
    await c.env.DB.batch(statements);
    console.log(JSON.stringify({ event: "medications_batch_created", count: medications.length, userId: user.id }));
    return c.json({ ok: true, count: medications.length, duplicated: false }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("UNIQUE") && msg.includes("batch_id")) {
      return c.json({ ok: true, count: medications.length, duplicated: true });
    }
    console.error(JSON.stringify({ event: "medications_batch_error", error: msg }));
    return c.json({ error: "Não foi possível salvar o lote de medicações. Nenhuma alteração parcial foi gravada." }, 500);
  }
});

clinicalRoutes.post("/medications/:id/adjust", async (c) => {
  const user = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT * FROM medications WHERE id = ?")
    .bind(id)
    .first<MedicationRow>();

  if (!existing) return c.json({ error: "Medicação não encontrada." }, 404);

  const parsed = medicationAdjustSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;

  const nextActive = d.change_type === "suspensao" ? 0 : 1;
  const nextDosage = d.change_type === "suspensao" ? existing.dosage : (d.new_dosage || existing.dosage);
  const nextSchedule = d.schedule_text !== undefined ? d.schedule_text : existing.schedule_text;
  const nextRemindersJson =
    d.reminder_times !== undefined ? JSON.stringify(d.reminder_times) : (existing.reminder_times_json ?? "[]");
  const nextNotes = d.notes !== undefined ? d.notes : existing.notes;
  const endedAt = d.change_type === "suspensao" ? d.changed_at : null;

  try {
    const [updateRes] = await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE medications SET dosage = ?, schedule_text = ?, reminder_times_json = ?, notes = ?, active = ?, ended_at = ?
         WHERE id = ? RETURNING *`
      ).bind(nextDosage, nextSchedule, nextRemindersJson, nextNotes, nextActive, endedAt, id),
      c.env.DB.prepare(
        `INSERT INTO medication_changes (
          medication_id, medication_name, change_type, previous_dosage, new_dosage, reason, changed_at, recorded_by_id, recorded_by_name
        )
        SELECT id, name, ?, ?, ?, ?, ?, ?, ?
        FROM medications WHERE id = ?`
      ).bind(
        d.change_type,
        existing.dosage,
        d.change_type === "suspensao" ? "Suspensa" : nextDosage,
        d.reason,
        d.changed_at,
        user.id,
        user.name,
        id
      ),
    ]);

    const rawUpdated = updateRes.results?.[0] as MedicationRow | undefined;
    const updated = rawUpdated ? mapMedicationRow(rawUpdated) : null;
    console.log(JSON.stringify({ event: "medication_adjusted", medicationId: id, changeType: d.change_type, userId: user.id }));
    return c.json({ medication: updated });
  } catch (err) {
    console.error(JSON.stringify({ event: "medication_adjust_error", error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: "Não foi possível registrar o ajuste. Nenhuma alteração foi gravada." }, 500);
  }
});

clinicalRoutes.patch("/medications/:id/reminders", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const parsed = medicationRemindersSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Horários inválidos." }, 400);
  }

  const updated = await c.env.DB.prepare(
    "UPDATE medications SET reminder_times_json = ? WHERE id = ? RETURNING *"
  )
    .bind(JSON.stringify(parsed.data.reminder_times), id)
    .first<MedicationRow>();

  if (!updated) return c.json({ error: "Medicação não encontrada." }, 404);
  return c.json({ medication: mapMedicationRow(updated) });
});

const ALLOWED_PRESCRIPTION_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
]);
const MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
};
const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
};
const MAX_PRESCRIPTION_BYTES = 8 * 1024 * 1024; // 8 MB

function resolvePrescriptionMimeType(file: File): string | null {
  const rawType = file.type.toLowerCase().trim();
  const normalized = MIME_ALIASES[rawType] ?? rawType;
  if (ALLOWED_PRESCRIPTION_TYPES.has(normalized)) {
    return normalized;
  }
  if (!normalized || normalized === "application/octet-stream") {
    const ext = file.name.split(".").pop()?.toLowerCase().trim();
    if (ext && ext in EXTENSION_TO_MIME) {
      return EXTENSION_TO_MIME[ext];
    }
  }
  return null;
}

clinicalRoutes.post("/medications/scan", async (c) => {
  const apiKey = c.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return c.json(
      {
        error:
          "A chave da API do Gemini (GEMINI_API_KEY) ainda não foi configurada no Worker na Cloudflare.",
      },
      503
    );
  }

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return c.json({ error: "Envie uma foto ou PDF da receita." }, 400);
  }

  const mimeType = resolvePrescriptionMimeType(file);
  if (!mimeType) {
    return c.json({ error: "Formato não suportado. Use JPG, PNG, WEBP, HEIC ou PDF." }, 400);
  }

  if (file.size === 0 || file.size > MAX_PRESCRIPTION_BYTES) {
    return c.json({ error: "O arquivo deve ter no máximo 8 MB." }, 400);
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { medications, model } = await extractMedicationsFromPrescription(apiKey, bytes, mimeType);
    console.log(
      JSON.stringify({
        event: "prescription_scanned",
        count: medications.length,
        model,
        mimeType,
        userId: c.get("user").id,
      })
    );
    return c.json({ medications });
  } catch (err) {
    if (err instanceof GeminiApiError) {
      console.error(
        JSON.stringify({
          event: "prescription_scan_error",
          code: err.code,
          status: err.status,
          model: err.model,
          mimeType,
          error: err.message,
        })
      );
      if (err.code === "auth_error") {
        return c.json(
          {
            error:
              "A chave da API do Gemini (GEMINI_API_KEY) parece inválida ou sem permissão. Verifique o secret na Cloudflare.",
          },
          503
        );
      }
      if (err.code === "rate_limited") {
        return c.json(
          { error: "Limite temporário da IA atingido. Aguarde alguns segundos e tente novamente." },
          429
        );
      }
      if (err.code === "invalid_input") {
        return c.json(
          { error: "Não foi possível processar esse arquivo. Tente enviar outra foto (JPG/PNG) ou um PDF legível." },
          400
        );
      }
    } else {
      console.error(
        JSON.stringify({
          event: "prescription_scan_error",
          mimeType,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
    return c.json({ error: "Não foi possível ler a receita com a IA. Tente uma foto mais nítida ou adicione manualmente." }, 502);
  }
});

clinicalRoutes.get("/weights", async (c) => {
  const { limit, offset } = parsePagination(
    c.req.query("limit"),
    c.req.query("offset"),
    DEFAULT_LIST_LIMIT,
    MAX_LIST_LIMIT
  );
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM weight_logs ORDER BY measured_at DESC, id DESC LIMIT ? OFFSET ?"
  )
    .bind(limit + 1, offset)
    .all();
  const hasMore = results.length > limit;
  return c.json({
    weights: hasMore ? results.slice(0, limit) : results,
    pagination: { limit, offset, hasMore },
  });
});

clinicalRoutes.post("/weights", async (c) => {
  const user = c.get("user");
  const parsed = weightInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados de peso inválidos." }, 400);
  }
  const d = parsed.data;
  const row = await c.env.DB.prepare(
    `INSERT INTO weight_logs (weight_kg, measured_at, notes, recorded_by_id, recorded_by_name)
     VALUES (?, ?, ?, ?, ?) RETURNING *`
  )
    .bind(d.weight_kg, d.measured_at, d.notes, user.id, user.name)
    .first();
  return c.json({ weight: row }, 201);
});

clinicalRoutes.delete("/weights/:id", async (c) => {
  const user = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT id, recorded_by_id FROM weight_logs WHERE id = ?")
    .bind(id)
    .first<{ id: number; recorded_by_id: number | null }>();
  if (!existing) return c.json({ error: "Peso não encontrado." }, 404);
  if (user.role !== "admin" && existing.recorded_by_id !== user.id) {
    return c.json({ error: "Sem permissão para excluir." }, 403);
  }
  await c.env.DB.prepare("DELETE FROM weight_logs WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

clinicalRoutes.get("/exams", async (c) => {
  const { limit, offset } = parsePagination(
    c.req.query("limit"),
    c.req.query("offset"),
    DEFAULT_LIST_LIMIT,
    MAX_LIST_LIMIT
  );
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM exams_appointments ORDER BY event_date DESC, id DESC LIMIT ? OFFSET ?"
  )
    .bind(limit + 1, offset)
    .all();
  const hasMore = results.length > limit;
  return c.json({
    exams: hasMore ? results.slice(0, limit) : results,
    pagination: { limit, offset, hasMore },
  });
});

clinicalRoutes.post("/exams", async (c) => {
  const user = c.get("user");
  const parsed = examInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados do exame/consulta inválidos." }, 400);
  }
  const d = parsed.data;
  const row = await c.env.DB.prepare(
    `INSERT INTO exams_appointments (event_date, kind, title, vet_notes, file_url, recorded_by_id, recorded_by_name)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`
  )
    .bind(d.event_date, d.kind, d.title, d.vet_notes, d.file_url, user.id, user.name)
    .first();
  return c.json({ exam: row }, 201);
});

clinicalRoutes.delete("/exams/:id", async (c) => {
  const user = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT id, recorded_by_id FROM exams_appointments WHERE id = ?")
    .bind(id)
    .first<{ id: number; recorded_by_id: number | null }>();
  if (!existing) return c.json({ error: "Registro não encontrado." }, 404);
  if (user.role !== "admin" && existing.recorded_by_id !== user.id) {
    return c.json({ error: "Sem permissão para excluir." }, 403);
  }
  await c.env.DB.prepare("DELETE FROM exams_appointments WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

clinicalRoutes.get("/report", async (c) => {
  const from = c.req.query("from")?.trim() || "";
  const to = c.req.query("to")?.trim() || "";
  const data = await buildReportData(c.env.DB, from, to);
  return c.json(data);
});

clinicalRoutes.get("/report/shares", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, label, period_from, period_to, include_weights, include_exams, expires_at, created_by_name, created_at
     FROM vet_share_links
     WHERE expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     ORDER BY created_at DESC
     LIMIT 20`
  ).all();
  return c.json({ shares: results });
});

clinicalRoutes.post("/report/share", async (c) => {
  const user = c.get("user");
  const parsed = vetShareCreateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;
  const token = generateShareToken(24);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + d.expiresInDays * 24 * 60 * 60 * 1000).toISOString();

  // Limpeza oportunista de links já expirados
  await c.env.DB.prepare(
    "DELETE FROM vet_share_links WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"
  ).run();

  const created = await c.env.DB.prepare(
    `INSERT INTO vet_share_links (
      token_hash, label, period_from, period_to, include_weights, include_exams, expires_at, created_by_id, created_by_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING id, label, period_from, period_to, include_weights, include_exams, expires_at, created_by_name, created_at`
  )
    .bind(
      tokenHash,
      d.label,
      d.from,
      d.to,
      d.includeWeights ? 1 : 0,
      d.includeExams ? 1 : 0,
      expiresAt,
      user.id,
      user.name
    )
    .first();

  console.log(JSON.stringify({ event: "vet_share_created", userId: user.id, expiresInDays: d.expiresInDays }));
  return c.json({ share: created, token }, 201);
});

clinicalRoutes.delete("/report/shares/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);
  await c.env.DB.prepare("DELETE FROM vet_share_links WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});
