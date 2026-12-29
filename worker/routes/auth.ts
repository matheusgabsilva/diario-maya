import { Hono } from "hono";
import type { AppEnv } from "../lib/auth.ts";
import { clearSessionCookie, requireAuth, resolveSessionUser, setSessionCookie } from "../lib/auth.ts";
import { hashPin, normalizeMemberName, verifyDummyPin, verifyPin } from "../lib/crypto.ts";
import {
  buildLoginRateLimitRules,
  checkRateLimit,
  clearLoginRateLimitOnSuccess,
  recordRateLimitFailure,
} from "../lib/rateLimit.ts";
import { loginSchema, setupSchema } from "../lib/validation.ts";

export const authRoutes = new Hono<AppEnv>();

const GENERIC_AUTH_ERROR = "Nome ou PIN incorretos.";
const GENERIC_LOCK_ERROR = "Muitas tentativas. Aguarde alguns minutos e tente novamente.";

function getClientIp(req: { header: (name: string) => string | undefined }): string {
  return (req.header("cf-connecting-ip") ?? "unknown").slice(0, 64);
}

authRoutes.get("/status", async (c) => {
  const countRow = await c.env.DB.prepare("SELECT COUNT(*) as total FROM users").first<{ total: number }>();
  const needsSetup = (countRow?.total ?? 0) === 0;
  const user = needsSetup ? null : await resolveSessionUser(c);
  return c.json({ needsSetup, user });
});

authRoutes.get("/members", requireAuth, async (c) => {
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
    return c.json({ error: GENERIC_AUTH_ERROR }, 400);
  }

  const normalizedInputName = normalizeMemberName(parsed.data.name);
  if (!normalizedInputName) {
    return c.json({ error: GENERIC_AUTH_ERROR }, 400);
  }

  const clientIp = getClientIp(c.req);
  const nowSec = Math.floor(Date.now() / 1000);
  const rules = await buildLoginRateLimitRules(normalizedInputName, clientIp);

  const limitState = await checkRateLimit(c.env.DB, rules, nowSec);
  if (limitState.blocked) {
    c.header("Retry-After", String(limitState.retryAfterSec));
    console.log(JSON.stringify({ event: "login_rate_limited" }));
    return c.json({ error: GENERIC_LOCK_ERROR }, 429);
  }

  // Comparação em JS com normalização Unicode/pt-BR (LOWER() do SQLite é apenas ASCII)
  const { results: activeUsers } = await c.env.DB.prepare(
    "SELECT id, name, role, pin_hash, pin_salt FROM users WHERE active = 1"
  ).all<{
    id: number;
    name: string;
    role: "admin" | "family";
    pin_hash: string;
    pin_salt: string;
  }>();

  const matches = activeUsers.filter((u) => normalizeMemberName(u.name) === normalizedInputName);
  const user = matches.length === 1 ? matches[0] : null;

  let valid = false;
  if (user) {
    valid = await verifyPin(parsed.data.pin, user.pin_hash, user.pin_salt);
  } else {
    // Executa PBKDF2 fictício para reduzir diferença de tempo entre conta existente e inexistente
    await verifyDummyPin(parsed.data.pin);
  }

  if (!user || !valid) {
    const retryAfterSec = await recordRateLimitFailure(c.env.DB, rules, nowSec);
    console.log(JSON.stringify({ event: "login_failed" }));
    if (retryAfterSec > 0) {
      c.header("Retry-After", String(retryAfterSec));
      return c.json({ error: GENERIC_LOCK_ERROR }, 429);
    }
    return c.json({ error: GENERIC_AUTH_ERROR }, 401);
  }

  await clearLoginRateLimitOnSuccess(c.env.DB, rules);
  const sessionUser = { id: user.id, name: user.name, role: user.role };
  await setSessionCookie(c, sessionUser);
  console.log(JSON.stringify({ event: "login_success", userId: user.id }));
  return c.json({ user: sessionUser });
});

authRoutes.post("/logout", (c) => {
  clearSessionCookie(c);
  return c.json({ ok: true });
});
