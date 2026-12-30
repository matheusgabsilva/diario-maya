import { Hono } from "hono";
import type { AppEnv } from "./lib/auth.ts";
import { exportFullBackup, verifyBackupBearerToken } from "./lib/backup.ts";
import { sha256Hex } from "./lib/crypto.ts";
import { buildReportData } from "./lib/reportBuilder.ts";
import { authRoutes } from "./routes/auth.ts";
import { clinicalRoutes } from "./routes/clinical.ts";
import { adminRoutes } from "./routes/admin.ts";

const app = new Hono<AppEnv>();

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

app.use("/api/*", async (c, next) => {
  // Defesa em profundidade contra CSRF em rotas que alteram estado
  if (MUTATING_METHODS.has(c.req.method)) {
    const origin = c.req.header("origin");
    if (origin) {
      try {
        const reqOrigin = new URL(c.req.url).origin;
        if (new URL(origin).origin !== reqOrigin) {
          return c.json({ error: "Origem da requisição não permitida." }, 403);
        }
      } catch {
        return c.json({ error: "Origem da requisição inválida." }, 403);
      }
    }
  }

  await next();

  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  c.header("Cache-Control", "no-store");

  const contentType = c.res.headers.get("content-type");
  if (contentType && contentType.includes("application/json") && !contentType.toLowerCase().includes("charset=")) {
    c.res.headers.set("content-type", "application/json; charset=utf-8");
  }
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      event: "worker_error",
      path: c.req.path,
      method: c.req.method,
      error: err instanceof Error ? err.message : String(err),
    })
  );
  return c.json({ error: "Erro interno ao processar a solicitação." }, 500);
});

app.get("/api/health", async (c) => {
  const row = await c.env.DB.prepare("SELECT 1 as ok").first<{ ok: number }>();
  return c.json({ ok: row?.ok === 1 });
});

// Rota dedicada para backup automatizado (n8n / rclone) autenticada por Bearer BACKUP_TOKEN
app.get("/api/backup/snapshot", async (c) => {
  const authResult = await verifyBackupBearerToken(
    c.req.header("authorization"),
    c.env.BACKUP_TOKEN
  );
  if (authResult === "unconfigured") {
    return c.json(
      { error: "BACKUP_TOKEN não configurado no Worker na Cloudflare." },
      503
    );
  }
  if (authResult === "unauthorized") {
    return c.json({ error: "Token de backup inválido ou ausente." }, 401);
  }

  const snapshot = await exportFullBackup(c.env.DB);
  console.log(
    JSON.stringify({
      event: "backup_snapshot_exported",
      backupDateBrt: snapshot.backupDateBrt,
      seizures: snapshot.counts.seizures,
      medications: snapshot.counts.medications,
    })
  );
  return c.json(snapshot);
});

// Rota pública somente leitura para veterinário com token temporário
app.get("/api/shared/:token", async (c) => {
  const token = c.req.param("token")?.trim();
  if (!token || token.length < 16 || token.length > 128) {
    return c.json({ error: "Link inválido ou expirado." }, 404);
  }

  const tokenHash = await sha256Hex(token);
  const link = await c.env.DB.prepare(
    `SELECT label, period_from, period_to, include_weights, include_exams, expires_at
     FROM vet_share_links
     WHERE token_hash = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
  )
    .bind(tokenHash)
    .first<{
      label: string;
      period_from: string;
      period_to: string;
      include_weights: number;
      include_exams: number;
      expires_at: string;
    }>();

  if (!link) {
    return c.json({ error: "Este link de compartilhamento é inválido ou já expirou." }, 404);
  }

  const report = await buildReportData(c.env.DB, link.period_from, link.period_to);
  return c.json({
    share: {
      label: link.label,
      expiresAt: link.expires_at,
      includeWeights: link.include_weights === 1,
      includeExams: link.include_exams === 1,
    },
    report: {
      ...report,
      weights: link.include_weights === 1 ? report.weights : [],
      exams: link.include_exams === 1 ? report.exams : [],
    },
  });
});

app.route("/api/auth", authRoutes);
app.route("/api", clinicalRoutes);
app.route("/api/admin", adminRoutes);

app.all("/api/*", (c) => c.json({ error: "Rota não encontrada." }, 404));

export default app;
