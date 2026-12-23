import { Hono } from "hono";
import type { AppEnv } from "../lib/auth.ts";
import { requireAuth } from "../lib/auth.ts";
import { examInputSchema, seizureInputSchema, weightInputSchema } from "../lib/validation.ts";

interface SeizureRow {
  id: number;
  occurred_at: string;
  duration_bucket: "< 1 min" | "1-2 min" | "2-5 min" | "> 5 min";
  duration_minutes: number | null;
  seizure_type: "generalizada" | "focal" | "atipica";
  signs_json: string;
  triggers_json: string;
  pre_ictal: string;
  post_ictal: string;
  recovery_minutes: number | null;
  rescue_given: number;
  rescue_details: string;
  video_url: string;
  notes: string;
  recorded_by_id: number | null;
  recorded_by_name: string;
  created_at: string;
  updated_at: string;
}

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function enrichSeizures(rows: SeizureRow[]) {
  // Rows expected ordered by occurred_at DESC; compute 24h cluster flags
  const timestamps = rows.map((r) => new Date(r.occurred_at).getTime());
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  return rows.map((row, idx) => {
    const ts = timestamps[idx];
    const hasCluster =
      Number.isFinite(ts) &&
      timestamps.some((otherTs, otherIdx) => otherIdx !== idx && Number.isFinite(otherTs) && Math.abs(ts - otherTs) <= ONE_DAY_MS);
    const isProlonged =
      row.duration_bucket === "> 5 min" || (row.duration_minutes !== null && row.duration_minutes > 5);

    return {
      id: row.id,
      occurred_at: row.occurred_at,
      duration_bucket: row.duration_bucket,
      duration_minutes: row.duration_minutes,
      seizure_type: row.seizure_type,
      signs: parseJsonArray(row.signs_json),
      triggers: parseJsonArray(row.triggers_json),
      pre_ictal: row.pre_ictal,
      post_ictal: row.post_ictal,
      recovery_minutes: row.recovery_minutes,
      rescue_given: row.rescue_given === 1,
      rescue_details: row.rescue_details,
      video_url: row.video_url,
      notes: row.notes,
      recorded_by_id: row.recorded_by_id,
      recorded_by_name: row.recorded_by_name,
      created_at: row.created_at,
      updated_at: row.updated_at,
      alerts: {
        cluster24h: hasCluster,
        prolonged: isProlonged,
      },
    };
  });
}

function computeDaysWithoutSeizure(latestOccurredAt: string | null): number | null {
  if (!latestOccurredAt) return null;
  const ts = new Date(latestOccurredAt).getTime();
  if (!Number.isFinite(ts)) return null;
  const diffDays = Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

export const clinicalRoutes = new Hono<AppEnv>();
clinicalRoutes.use("*", requireAuth);

clinicalRoutes.get("/dashboard", async (c) => {
  const [profile, medsRes, latestWeight, seizuresRes] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM pet_profile WHERE id = 1").first(),
    c.env.DB.prepare("SELECT * FROM medications WHERE active = 1 ORDER BY started_at DESC, id DESC").all(),
    c.env.DB.prepare("SELECT * FROM weight_logs ORDER BY measured_at DESC, id DESC LIMIT 1").first(),
    c.env.DB.prepare("SELECT * FROM seizures ORDER BY occurred_at DESC, id DESC LIMIT 30").all<SeizureRow>(),
  ]);

  const enriched = enrichSeizures(seizuresRes.results);
  const latestSeizure = enriched[0] ?? null;
  const daysWithoutSeizure = computeDaysWithoutSeizure(latestSeizure?.occurred_at ?? null);

  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const last30DaysCount = enriched.filter((s) => new Date(s.occurred_at).getTime() >= thirtyDaysAgo).length;

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentAlerts = enriched.filter(
    (s) => new Date(s.occurred_at).getTime() >= sevenDaysAgo && (s.alerts.cluster24h || s.alerts.prolonged)
  );

  return c.json({
    profile,
    activeMedications: medsRes.results,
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

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `SELECT * FROM seizures ${where} ORDER BY occurred_at DESC, id DESC LIMIT 500`;
  const { results } = await c.env.DB.prepare(sql).bind(...params).all<SeizureRow>();

  return c.json({ seizures: enrichSeizures(results) });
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
  const [meds, changes] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM medications ORDER BY active DESC, started_at DESC, id DESC").all(),
    c.env.DB.prepare("SELECT * FROM medication_changes ORDER BY changed_at DESC, id DESC LIMIT 100").all(),
  ]);
  return c.json({ medications: meds.results, changes: changes.results });
});

clinicalRoutes.get("/weights", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM weight_logs ORDER BY measured_at DESC, id DESC LIMIT 100"
  ).all();
  return c.json({ weights: results });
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
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM exams_appointments ORDER BY event_date DESC, id DESC LIMIT 100"
  ).all();
  return c.json({ exams: results });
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
  const toBound = to && to.length === 10 ? `${to}T23:59:59` : to;

  const seizureClauses: string[] = [];
  const seizureParams: unknown[] = [];
  if (from) {
    seizureClauses.push("occurred_at >= ?");
    seizureParams.push(from);
  }
  if (toBound) {
    seizureClauses.push("occurred_at <= ?");
    seizureParams.push(toBound);
  }
  const seizureWhere = seizureClauses.length ? `WHERE ${seizureClauses.join(" AND ")}` : "";

  const changeClauses: string[] = [];
  const changeParams: unknown[] = [];
  if (from) {
    changeClauses.push("changed_at >= ?");
    changeParams.push(from.slice(0, 10));
  }
  if (to) {
    changeClauses.push("changed_at <= ?");
    changeParams.push(to.slice(0, 10));
  }
  const changeWhere = changeClauses.length ? `WHERE ${changeClauses.join(" AND ")}` : "";

  const [profile, activeMeds, seizuresRes, changesRes, weightsRes, examsRes, latestSeizureRow] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM pet_profile WHERE id = 1").first(),
    c.env.DB.prepare("SELECT * FROM medications WHERE active = 1 ORDER BY started_at DESC").all(),
    c.env.DB.prepare(`SELECT * FROM seizures ${seizureWhere} ORDER BY occurred_at DESC, id DESC`).bind(...seizureParams).all<SeizureRow>(),
    c.env.DB.prepare(`SELECT * FROM medication_changes ${changeWhere} ORDER BY changed_at DESC, id DESC`).bind(...changeParams).all(),
    c.env.DB.prepare("SELECT * FROM weight_logs ORDER BY measured_at DESC, id DESC LIMIT 20").all(),
    c.env.DB.prepare("SELECT * FROM exams_appointments ORDER BY event_date DESC, id DESC LIMIT 30").all(),
    c.env.DB.prepare("SELECT occurred_at FROM seizures ORDER BY occurred_at DESC LIMIT 1").first<{ occurred_at: string }>(),
  ]);

  const seizures = enrichSeizures(seizuresRes.results);
  const approxMinutesMap: Record<string, number> = {
    "< 1 min": 0.75,
    "1-2 min": 1.5,
    "2-5 min": 3.5,
    "> 5 min": 6,
  };
  const durations = seizures.map((s) => s.duration_minutes ?? approxMinutesMap[s.duration_bucket] ?? 1);
  const avgDurationMin = durations.length
    ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1))
    : null;
  const maxDurationMin = durations.length ? Math.max(...durations) : null;

  // Average interval in days between consecutive seizures in period
  let avgIntervalDays: number | null = null;
  if (seizures.length >= 2) {
    const asc = [...seizures].sort((a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime());
    const intervals: number[] = [];
    for (let i = 1; i < asc.length; i++) {
      const diff = (new Date(asc[i].occurred_at).getTime() - new Date(asc[i - 1].occurred_at).getTime()) / (1000 * 60 * 60 * 24);
      intervals.push(Math.max(0, diff));
    }
    avgIntervalDays = Number((intervals.reduce((a, b) => a + b, 0) / intervals.length).toFixed(1));
  }

  return c.json({
    generatedAt: new Date().toISOString(),
    period: { from: from || null, to: to || null },
    profile,
    activeMedications: activeMeds.results,
    summary: {
      totalSeizures: seizures.length,
      daysWithoutSeizure: computeDaysWithoutSeizure(latestSeizureRow?.occurred_at ?? null),
      avgDurationMin,
      maxDurationMin,
      avgIntervalDays,
      prolongedCount: seizures.filter((s) => s.alerts.prolonged).length,
      clusterCount: seizures.filter((s) => s.alerts.cluster24h).length,
      rescueCount: seizures.filter((s) => s.rescue_given).length,
    },
    seizures,
    medicationChanges: changesRes.results,
    weights: weightsRes.results,
    exams: examsRes.results,
  });
});
