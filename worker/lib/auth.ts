import type { Context, Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { signSessionToken, verifySessionToken } from "./crypto.ts";

export interface SessionUser {
  id: number;
  name: string;
  role: "admin" | "family";
}

export type AppVariables = {
  user: SessionUser;
};

export type AppEnv = {
  Bindings: Env & { GEMINI_API_KEY?: string; BACKUP_TOKEN?: string };
  Variables: AppVariables;
};

export const SESSION_COOKIE_NAME = "maya_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias para uso rápido no celular

export async function getSessionSecret(env: Env): Promise<string> {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET não configurado no ambiente do Worker.");
  }
  return secret;
}

export async function resolveSessionUser(c: Context<AppEnv>): Promise<SessionUser | null> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return null;

  const secret = await getSessionSecret(c.env);
  const payload = await verifySessionToken(token, secret);
  if (!payload) return null;

  const row = await c.env.DB.prepare(
    "SELECT id, name, role, active FROM users WHERE id = ?"
  )
    .bind(payload.uid)
    .first<{ id: number; name: string; role: "admin" | "family"; active: number }>();

  if (!row || row.active !== 1) return null;
  return { id: row.id, name: row.name, role: row.role };
}

export async function setSessionCookie(c: Context<AppEnv>, user: SessionUser): Promise<void> {
  const secret = await getSessionSecret(c.env);
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const token = await signSessionToken({ uid: user.id, role: user.role, exp }, secret);
  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  const isHttps = new URL(c.req.url).protocol === "https:";
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
  });
}

export async function requireAuth(c: Context<AppEnv>, next: Next) {
  const user = await resolveSessionUser(c);
  if (!user) {
    return c.json({ error: "Sessão expirada ou não autenticada." }, 401);
  }
  c.set("user", user);
  await next();
}

export async function requireAdmin(c: Context<AppEnv>, next: Next) {
  const user = c.get("user");
  if (!user || user.role !== "admin") {
    return c.json({ error: "Acesso restrito a administradores." }, 403);
  }
  await next();
}
