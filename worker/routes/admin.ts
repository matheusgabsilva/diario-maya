import { Hono } from "hono";
import type { AppEnv } from "../lib/auth.ts";
import { requireAdmin, requireAuth } from "../lib/auth.ts";
import { hashPin } from "../lib/crypto.ts";
import {
  createUserSchema,
  medicationAdjustSchema,
  medicationInputSchema,
  profileUpdateSchema,
  updateUserSchema,
} from "../lib/validation.ts";

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("*", requireAuth, requireAdmin);

adminRoutes.put("/profile", async (c) => {
  const parsed = profileUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;
  const row = await c.env.DB.prepare(
    `UPDATE pet_profile SET
      name = ?, breed = ?, birth_date = ?, allergies = ?,
      vet_name = ?, vet_phone = ?, clinic_24h_name = ?, clinic_24h_phone = ?,
      rescue_protocol = ?, notes = ?,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = 1
     RETURNING *`
  )
    .bind(
      d.name,
      d.breed,
      d.birth_date,
      d.allergies,
      d.vet_name,
      d.vet_phone,
      d.clinic_24h_name,
      d.clinic_24h_phone,
      d.rescue_protocol,
      d.notes
    )
    .first();

  return c.json({ profile: row });
});

adminRoutes.post("/medications", async (c) => {
  const user = c.get("user");
  const parsed = medicationInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;

  const med = await c.env.DB.prepare(
    `INSERT INTO medications (name, dosage, schedule_text, notes, active, started_at)
     VALUES (?, ?, ?, ?, 1, ?) RETURNING *`
  )
    .bind(d.name, d.dosage, d.schedule_text, d.notes, d.started_at)
    .first<{ id: number; name: string; dosage: string }>();

  if (med) {
    await c.env.DB.prepare(
      `INSERT INTO medication_changes (
        medication_id, medication_name, change_type, previous_dosage, new_dosage, reason, changed_at, recorded_by_id, recorded_by_name
      ) VALUES (?, ?, 'inicio', '', ?, ?, ?, ?, ?)`
    )
      .bind(med.id, med.name, med.dosage, d.reason || "Início do protocolo", d.started_at, user.id, user.name)
      .run();
  }

  return c.json({ medication: med }, 201);
});

adminRoutes.post("/medications/:id/adjust", async (c) => {
  const user = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT * FROM medications WHERE id = ?")
    .bind(id)
    .first<{ id: number; name: string; dosage: string; schedule_text: string; notes: string; active: number }>();

  if (!existing) return c.json({ error: "Medicação não encontrada." }, 404);

  const parsed = medicationAdjustSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;

  const nextActive = d.change_type === "suspensao" ? 0 : 1;
  const nextDosage = d.change_type === "suspensao" ? existing.dosage : (d.new_dosage || existing.dosage);
  const nextSchedule = d.schedule_text !== undefined ? d.schedule_text : existing.schedule_text;
  const nextNotes = d.notes !== undefined ? d.notes : existing.notes;
  const endedAt = d.change_type === "suspensao" ? d.changed_at : null;

  const updated = await c.env.DB.prepare(
    `UPDATE medications SET dosage = ?, schedule_text = ?, notes = ?, active = ?, ended_at = ?
     WHERE id = ? RETURNING *`
  )
    .bind(nextDosage, nextSchedule, nextNotes, nextActive, endedAt, id)
    .first();

  await c.env.DB.prepare(
    `INSERT INTO medication_changes (
      medication_id, medication_name, change_type, previous_dosage, new_dosage, reason, changed_at, recorded_by_id, recorded_by_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      existing.name,
      d.change_type,
      existing.dosage,
      d.change_type === "suspensao" ? "Suspensa" : nextDosage,
      d.reason,
      d.changed_at,
      user.id,
      user.name
    )
    .run();

  return c.json({ medication: updated });
});

adminRoutes.get("/users", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, role, active, created_at FROM users ORDER BY role ASC, name ASC"
  ).all();
  return c.json({ users: results });
});

adminRoutes.post("/users", async (c) => {
  const parsed = createUserSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;
  const { hashHex, saltHex } = await hashPin(d.pin);

  const created = await c.env.DB.prepare(
    "INSERT INTO users (name, pin_hash, pin_salt, role, active) VALUES (?, ?, ?, ?, 1) RETURNING id, name, role, active, created_at"
  )
    .bind(d.name, hashHex, saltHex, d.role)
    .first();

  return c.json({ user: created }, 201);
});

adminRoutes.put("/users/:id", async (c) => {
  const currentUser = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "ID inválido." }, 400);

  const existing = await c.env.DB.prepare("SELECT id, name, role, active FROM users WHERE id = ?")
    .bind(id)
    .first<{ id: number; name: string; role: "admin" | "family"; active: number }>();
  if (!existing) return c.json({ error: "Usuário não encontrado." }, 404);

  const parsed = updateUserSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }
  const d = parsed.data;

  // Evita remover o próprio admin ou desativar o último admin ativo
  const nextRole = d.role ?? existing.role;
  const nextActive = d.active !== undefined ? (d.active ? 1 : 0) : existing.active;
  if (existing.id === currentUser.id && (nextRole !== "admin" || nextActive !== 1)) {
    return c.json({ error: "Você não pode remover seu próprio acesso de administrador." }, 400);
  }

  const nextName = d.name ?? existing.name;
  if (d.pin) {
    const { hashHex, saltHex } = await hashPin(d.pin);
    await c.env.DB.prepare(
      "UPDATE users SET name = ?, role = ?, active = ?, pin_hash = ?, pin_salt = ? WHERE id = ?"
    )
      .bind(nextName, nextRole, nextActive, hashHex, saltHex, id)
      .run();
  } else {
    await c.env.DB.prepare("UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?")
      .bind(nextName, nextRole, nextActive, id)
      .run();
  }

  const updated = await c.env.DB.prepare(
    "SELECT id, name, role, active, created_at FROM users WHERE id = ?"
  )
    .bind(id)
    .first();

  return c.json({ user: updated });
});

adminRoutes.get("/export", async (c) => {
  const [profile, users, weights, medications, medicationChanges, seizures, exams] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM pet_profile WHERE id = 1").first(),
    c.env.DB.prepare("SELECT id, name, role, active, created_at FROM users ORDER BY id").all(),
    c.env.DB.prepare("SELECT * FROM weight_logs ORDER BY measured_at DESC").all(),
    c.env.DB.prepare("SELECT * FROM medications ORDER BY id").all(),
    c.env.DB.prepare("SELECT * FROM medication_changes ORDER BY changed_at DESC").all(),
    c.env.DB.prepare("SELECT * FROM seizures ORDER BY occurred_at DESC").all(),
    c.env.DB.prepare("SELECT * FROM exams_appointments ORDER BY event_date DESC").all(),
  ]);

  return c.json({
    exportedAt: new Date().toISOString(),
    profile,
    users: users.results,
    weights: weights.results,
    medications: medications.results,
    medicationChanges: medicationChanges.results,
    seizures: seizures.results,
    exams: exams.results,
  });
});
