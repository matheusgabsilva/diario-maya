import { Hono } from "hono";
import type { AppEnv } from "../lib/auth.ts";
import { clearSessionCookie, resolveSessionUser, setSessionCookie } from "../lib/auth.ts";
import { hashPin, verifyPin } from "../lib/crypto.ts";
import { loginSchema, setupSchema } from "../lib/validation.ts";

export const authRoutes = new Hono<AppEnv>();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;

function getClientIp(req: { header: (name: string) => string | undefined }): string {
  return (req.header("cf-connecting-ip") ?? "unknown").slice(0, 64);
}

authRoutes.get("/status", async (c) => {
  const countRow = await c.env.DB.prepare("SELECT COUNT(*) as total FROM users").first<{ total: number }>();
  const needsSetup = (countRow?.total ?? 0) === 0;
  const user = needsSetup ? null : await resolveSessionUser(c);
  return c.json({ needsSetup, user });
});

authRoutes.get("/members", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, role FROM users WHERE active = 1 ORDER BY role ASC, name ASC"
  ).all<{ id: number; name: string; role: "admin" | "family" }>();
  return c.json({ members: results });
});

authRoutes.post("/setup", async (c) => {
  const parsed = setupSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  }

  const { adminName, pin, petName, breed, birthDate } = parsed.data;
  const { hashHex, saltHex } = await hashPin(pin);

  // Inserção atômica para evitar condição de corrida criando dois admins simultâneos
  const inserted = await c.env.DB.prepare(
    `INSERT INTO users (name, pin_hash, pin_salt, role, active)
     SELECT ?, ?, ?, 'admin', 1
     WHERE NOT EXISTS (SELECT 1 FROM users)
     RETURNING id, name, role`
  )
    .bind(adminName, hashHex, saltHex)
    .first<{ id: number; name: string; role: "admin" | "family" }>();

  if (!inserted) {
    return c.json({ error: "O sistema já foi configurado." }, 409);
  }

  await c.env.DB.prepare(
    `UPDATE pet_profile
     SET name = ?, breed = ?, birth_date = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = 1`
  )
    .bind(petName, breed, birthDate)
    .run();

  await setSessionCookie(c, inserted);
  console.log(JSON.stringify({ event: "initial_setup_completed", adminId: inserted.id }));
  return c.json({ user: inserted }, 201);
});

authRoutes.post("/login", async (c) => {
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Informe membro e PIN válido." }, 400);
  }

  const clientIp = getClientIp(c.req);
  const nowSec = Math.floor(Date.now() / 1000);

  const attempt = await c.env.DB.prepare(
    "SELECT failed_count, locked_until FROM login_attempts WHERE user_id = ? AND client_ip = ?"
  )
    .bind(parsed.data.userId, clientIp)
    .first<{ failed_count: number; locked_until: number | null }>();

  if (attempt?.locked_until && attempt.locked_until > nowSec) {
    const minutesLeft = Math.max(1, Math.ceil((attempt.locked_until - nowSec) / 60));
    console.log(JSON.stringify({ event: "login_locked", userId: parsed.data.userId }));
    return c.json(
      { error: `Muitas tentativas incorretas. Aguarde ${minutesLeft} minuto(s) para tentar novamente.` },
      429
    );
  }

  const user = await c.env.DB.prepare(
    "SELECT id, name, role, pin_hash, pin_salt, active FROM users WHERE id = ?"
  )
    .bind(parsed.data.userId)
    .first<{
      id: number;
      name: string;
      role: "admin" | "family";
      pin_hash: string;
      pin_salt: string;
      active: number;
    }>();

  if (!user || user.active !== 1) {
    return c.json({ error: "Usuário não encontrado ou inativo." }, 401);
  }

  const valid = await verifyPin(parsed.data.pin, user.pin_hash, user.pin_salt);
  if (!valid) {
    const prevCount = attempt?.locked_until && attempt.locked_until <= nowSec ? 0 : (attempt?.failed_count ?? 0);
    const nextCount = prevCount + 1;
    const lockedUntil = nextCount >= MAX_FAILED_ATTEMPTS ? nowSec + LOCKOUT_SECONDS : null;

    await c.env.DB.prepare(
      `INSERT INTO login_attempts (user_id, client_ip, failed_count, locked_until, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, client_ip) DO UPDATE SET
         failed_count = excluded.failed_count,
         locked_until = excluded.locked_until,
         updated_at = excluded.updated_at`
    )
      .bind(user.id, clientIp, nextCount, lockedUntil, nowSec)
      .run();

    console.log(JSON.stringify({ event: "login_failed", userId: user.id, attempt: nextCount }));
    if (lockedUntil) {
      return c.json(
        { error: "Muitas tentativas incorretas. Acesso bloqueado por 15 minutos." },
        429
      );
    }
    const remaining = MAX_FAILED_ATTEMPTS - nextCount;
    return c.json({ error: `PIN incorreto. Restam ${remaining} tentativa(s).` }, 401);
  }

  await c.env.DB.prepare("DELETE FROM login_attempts WHERE user_id = ? AND client_ip = ?")
    .bind(user.id, clientIp)
    .run();

  const sessionUser = { id: user.id, name: user.name, role: user.role };
  await setSessionCookie(c, sessionUser);
  console.log(JSON.stringify({ event: "login_success", userId: user.id }));
  return c.json({ user: sessionUser });
});

authRoutes.post("/logout", (c) => {
  clearSessionCookie(c);
  return c.json({ ok: true });
});
