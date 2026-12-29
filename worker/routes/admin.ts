import { Hono } from "hono";
import type { AppEnv } from "../lib/auth.ts";
import { requireAdmin, requireAuth } from "../lib/auth.ts";
import { hashPin, normalizeMemberName } from "../lib/crypto.ts";
import {
  createUserSchema,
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
  const norm = normalizeMemberName(d.name);
  const { results: existingUsers } = await c.env.DB.prepare("SELECT name FROM users").all<{ name: string }>();
  if (existingUsers.some((u) => normalizeMemberName(u.name) === norm)) {
    return c.json({ error: "Já existe um familiar cadastrado com esse nome." }, 409);
  }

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

  const nextName = d.name ?? existing.name;
  const nextNorm = normalizeMemberName(nextName);
  const { results: otherUsers } = await c.env.DB.prepare("SELECT id, name, role, active FROM users WHERE id != ?")
    .bind(id)
    .all<{ id: number; name: string; role: "admin" | "family"; active: number }>();
  if (otherUsers.some((u) => normalizeMemberName(u.name) === nextNorm)) {
    return c.json({ error: "Já existe outro familiar cadastrado com esse nome." }, 409);
  }

  // Evita remover o próprio admin ou desativar/rebaixar o último admin ativo
  const nextRole = d.role ?? existing.role;
  const nextActive = d.active !== undefined ? (d.active ? 1 : 0) : existing.active;
  if (existing.id === currentUser.id && (nextRole !== "admin" || nextActive !== 1)) {
    return c.json({ error: "Você não pode remover seu próprio acesso de administrador." }, 400);
  }
  if (existing.role === "admin" && existing.active === 1 && (nextRole !== "admin" || nextActive !== 1)) {
    const remainingAdmins = otherUsers.filter((u) => u.role === "admin" && u.active === 1).length;
    if (remainingAdmins === 0) {
      return c.json({ error: "É necessário manter ao menos um administrador ativo." }, 400);
    }
  }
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
