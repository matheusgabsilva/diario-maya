import { sha256Hex } from "./crypto.ts";

export interface RateLimitRule {
  scope: "pair" | "account" | "ip" | "global";
  key: string;
  maxAttempts: number;
  windowSeconds: number;
  lockSeconds: number;
}

const STALE_AFTER_SECONDS = 60 * 60 * 24; // 24h

export async function buildLoginRateLimitRules(
  normalizedName: string,
  clientIp: string
): Promise<RateLimitRule[]> {
  const [pairKey, accountKey, ipKey, globalKey] = await Promise.all([
    sha256Hex(`pair:${normalizedName}:${clientIp}`),
    sha256Hex(`account:${normalizedName}`),
    sha256Hex(`ip:${clientIp}`),
    sha256Hex("global:login"),
  ]);

  return [
    { scope: "pair", key: pairKey, maxAttempts: 5, windowSeconds: 15 * 60, lockSeconds: 15 * 60 },
    { scope: "account", key: accountKey, maxAttempts: 12, windowSeconds: 30 * 60, lockSeconds: 30 * 60 },
    { scope: "ip", key: ipKey, maxAttempts: 20, windowSeconds: 15 * 60, lockSeconds: 15 * 60 },
    { scope: "global", key: globalKey, maxAttempts: 60, windowSeconds: 5 * 60, lockSeconds: 5 * 60 },
  ];
}

export async function checkRateLimit(
  db: D1Database,
  rules: RateLimitRule[],
  nowSec: number
): Promise<{ blocked: boolean; retryAfterSec: number }> {
  const placeholders = rules.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      `SELECT scope_key, locked_until FROM auth_rate_limits WHERE scope_key IN (${placeholders})`
    )
    .bind(...rules.map((r) => r.key))
    .all<{ scope_key: string; locked_until: number | null }>();

  let maxRetry = 0;
  for (const row of results) {
    if (row.locked_until && row.locked_until > nowSec) {
      maxRetry = Math.max(maxRetry, row.locked_until - nowSec);
    }
  }

  return { blocked: maxRetry > 0, retryAfterSec: maxRetry };
}

export async function recordRateLimitFailure(
  db: D1Database,
  rules: RateLimitRule[],
  nowSec: number
): Promise<number> {
  const placeholders = rules.map(() => "?").join(", ");
  const { results } = await db
    .prepare(
      `SELECT scope_key, failed_count, locked_until, updated_at FROM auth_rate_limits WHERE scope_key IN (${placeholders})`
    )
    .bind(...rules.map((r) => r.key))
    .all<{ scope_key: string; failed_count: number; locked_until: number | null; updated_at: number }>();

  const existingMap = new Map(results.map((r) => [r.scope_key, r]));
  const statements: D1PreparedStatement[] = [
    // Limpeza oportunista de registros expirados/antigos
    db.prepare(
      "DELETE FROM auth_rate_limits WHERE (locked_until IS NOT NULL AND locked_until <= ? AND updated_at < ?) OR updated_at < ?"
    ).bind(nowSec, nowSec - 3600, nowSec - STALE_AFTER_SECONDS),
  ];

  let maxRetry = 0;
  for (const rule of rules) {
    const prev = existingMap.get(rule.key);
    const expiredLock = Boolean(prev?.locked_until && prev.locked_until <= nowSec);
    const expiredWindow = Boolean(prev && nowSec - prev.updated_at > rule.windowSeconds);
    const baseCount = !prev || expiredLock || expiredWindow ? 0 : prev.failed_count;
    const nextCount = baseCount + 1;
    const lockedUntil = nextCount >= rule.maxAttempts ? nowSec + rule.lockSeconds : null;

    if (lockedUntil) {
      maxRetry = Math.max(maxRetry, rule.lockSeconds);
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO auth_rate_limits (scope_key, failed_count, locked_until, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(scope_key) DO UPDATE SET
             failed_count = excluded.failed_count,
             locked_until = excluded.locked_until,
             updated_at = excluded.updated_at`
        )
        .bind(rule.key, nextCount, lockedUntil, nowSec)
    );
  }

  await db.batch(statements);
  return maxRetry;
}

export async function clearLoginRateLimitOnSuccess(
  db: D1Database,
  rules: RateLimitRule[]
): Promise<void> {
  const keysToClear = rules.filter((r) => r.scope === "pair" || r.scope === "account").map((r) => r.key);
  if (keysToClear.length === 0) return;
  const placeholders = keysToClear.map(() => "?").join(", ");
  await db
    .prepare(`DELETE FROM auth_rate_limits WHERE scope_key IN (${placeholders})`)
    .bind(...keysToClear)
    .run();
}
