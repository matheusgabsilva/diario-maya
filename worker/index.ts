import { Hono } from "hono";
import type { AppEnv } from "./lib/auth.ts";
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

app.route("/api/auth", authRoutes);
app.route("/api", clinicalRoutes);
app.route("/api/admin", adminRoutes);

app.all("/api/*", (c) => c.json({ error: "Rota não encontrada." }, 404));

export default app;
