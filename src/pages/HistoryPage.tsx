import { useEffect, useRef, useState } from "react";
import { Plus, Search, Video, Pencil, Trash2, AlertTriangle } from "lucide-react";
import { ErrorCard } from "../components/StatusViews.tsx";
import { apiFetch } from "../lib/api.ts";
import { SEIZURE_TYPE_LABELS, formatDateTime, safeExternalUrl } from "../lib/format.ts";
import type { PaginationInfo, Seizure, SeizureType, User } from "../types.ts";

interface HistoryPageProps {
  user: User;
  refreshToken: number;
  onNewSeizure: () => void;
  onEditSeizure: (s: Seizure) => void;
  onDeleted: () => void;
}

export function HistoryPage({
  user,
  refreshToken,
  onNewSeizure,
  onEditSeizure,
  onDeleted,
}: HistoryPageProps) {
  const [seizures, setSeizures] = useState<Seizure[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [type, setType] = useState<string>("");
  const [q, setQ] = useState("");
  const [submittedQ, setSubmittedQ] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const requestIdRef = useRef(0);

  async function loadSeizures(offset = 0, append = false, queryText = submittedQ) {
    const reqId = ++requestIdRef.current;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError("");
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (type) params.set("type", type);
    if (queryText.trim()) params.set("q", queryText.trim());
    if (offset > 0) params.set("offset", String(offset));

    try {
      const res = await apiFetch<{ seizures: Seizure[]; pagination?: PaginationInfo }>(
        `/api/seizures?${params.toString()}`
      );
      if (reqId !== requestIdRef.current) return;
      setSeizures((prev) => (append ? [...prev, ...res.seizures] : res.seizures));
      setHasMore(Boolean(res.pagination?.hasMore));
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : "Erro ao carregar histórico.");
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    void loadSeizures(0, false, submittedQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken, from, to, type, submittedQ]);

  async function handleDelete(id: number) {
    if (!window.confirm("Tem certeza que deseja excluir este registro de crise?")) return;
    setDeletingId(id);
    try {
      await apiFetch(`/api/seizures/${id}`, { method: "DELETE" });
      onDeleted();
      await loadSeizures(0, false, submittedQ);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao excluir.");
    } finally {
      setDeletingId(null);
    }
  }

  const hasFilters = Boolean(from || to || type || q.trim() || submittedQ.trim());

  function clearFilters() {
    setFrom("");
    setTo("");
    setType("");
    setQ("");
    setSubmittedQ("");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Histórico de Crises</h1>
          <p className="text-sm text-ink-muted">
            Linha do tempo detalhada com filtros e identificação de quem registrou
          </p>
        </div>
        <button
          type="button"
          onClick={onNewSeizure}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-danger hover:bg-danger/90 text-white font-semibold px-4 py-2.5 text-sm transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Registrar Crise
        </button>
      </div>

      {/* Filtros */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = q.trim();
          if (trimmed === submittedQ) {
            void loadSeizures(0, false, trimmed);
          } else {
            setSubmittedQ(trimmed);
          }
        }}
        className="bg-surface border border-border rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
      >
        <div>
          <label htmlFor="f-from" className="block text-xs font-medium text-ink-muted mb-1">
            De
          </label>
          <input
            id="f-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>
        <div>
          <label htmlFor="f-to" className="block text-xs font-medium text-ink-muted mb-1">
            Até
          </label>
          <input
            id="f-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
          />
        </div>
        <div>
          <label htmlFor="f-type" className="block text-xs font-medium text-ink-muted mb-1">
            Tipo
          </label>
          <select
            id="f-type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">Todos</option>
            {(Object.keys(SEIZURE_TYPE_LABELS) as SeizureType[]).map((k) => (
              <option key={k} value={k}>
                {SEIZURE_TYPE_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-2 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="f-q" className="block text-xs font-medium text-ink-muted mb-1">
              Buscar texto / sinal / gatilho
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="f-q"
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Ex.: fogos, espuma, dormindo"
                className="w-full rounded-xl border border-border bg-surface pl-9 pr-3 py-2 text-sm text-ink"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold cursor-pointer"
          >
            Filtrar
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={() => void clearFilters()}
              className="px-3 py-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-sm font-medium text-ink-muted hover:text-ink cursor-pointer shrink-0"
            >
              Limpar
            </button>
          )}
        </div>
      </form>

      {error && (
        <ErrorCard message={error} onRetry={() => void loadSeizures()} />
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-32 rounded-2xl bg-surface border border-border animate-pulse" />
          <div className="h-32 rounded-2xl bg-surface border border-border animate-pulse" />
        </div>
      ) : error && seizures.length === 0 ? null : seizures.length === 0 ? (
        <div className="bg-surface border border-border rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">Nenhum registro encontrado para os filtros atuais.</p>
          <p className="text-xs text-ink-muted">
            Limpe os filtros ou clique em "Registrar Crise" para criar a primeira anotação.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {seizures.map((s) => {
            const canEdit = user.role === "admin" || s.recorded_by_id === user.id;
            return (
              <article
                key={s.id}
                className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-ink tabular-nums">
                        {formatDateTime(s.occurred_at)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-surface-muted font-mono text-xs font-semibold text-ink">
                        {s.duration_minutes !== null && s.duration_minutes !== undefined
                          ? `${s.duration_minutes} min (${s.duration_bucket})`
                          : s.duration_bucket}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-primary-soft text-primary text-xs font-semibold">
                        {SEIZURE_TYPE_LABELS[s.seizure_type]}
                      </span>
                      {s.alerts.prolonged && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-danger-soft text-danger text-xs font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Prolongada
                        </span>
                      )}
                      {s.alerts.cluster24h && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-warning-soft text-warning text-xs font-semibold">
                          Cluster 24h
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      Registrado por <strong className="font-semibold text-ink">{s.recorded_by_name}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {safeExternalUrl(s.video_url) && (
                      <a
                        href={safeExternalUrl(s.video_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary-soft text-primary text-xs font-semibold hover:bg-primary/15"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Vídeo
                      </a>
                    )}
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditSeizure(s)}
                          title="Editar"
                          aria-label="Editar crise"
                          className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === s.id}
                          onClick={() => handleDelete(s.id)}
                          title="Excluir"
                          aria-label="Excluir crise"
                          className="p-2 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {s.signs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {s.signs.map((sign) => (
                      <span
                        key={sign}
                        className="px-2.5 py-0.5 rounded-full border border-border bg-canvas text-xs text-ink"
                      >
                        {sign}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                  {(s.triggers.length > 0 || s.pre_ictal) && (
                    <div className="rounded-xl bg-surface-muted/60 px-3 py-2">
                      <div className="text-xs font-semibold text-ink-muted mb-0.5">Antes da crise</div>
                      <div className="text-ink">
                        {s.triggers.length > 0 ? s.triggers.join(", ") : ""}
                        {s.triggers.length > 0 && s.pre_ictal ? " — " : ""}
                        {s.pre_ictal}
                      </div>
                    </div>
                  )}

                  {(s.post_ictal || s.recovery_minutes !== null) && (
                    <div className="rounded-xl bg-surface-muted/60 px-3 py-2">
                      <div className="text-xs font-semibold text-ink-muted mb-0.5">Pós-crise</div>
                      <div className="text-ink">
                        {s.post_ictal}
                        {s.recovery_minutes !== null
                          ? `${s.post_ictal ? " · " : ""}Recuperação: ~${s.recovery_minutes} min`
                          : ""}
                      </div>
                    </div>
                  )}
                </div>

                {s.rescue_given && (
                  <div className="rounded-xl bg-warning-soft border border-warning/25 px-3 py-2 text-xs text-warning">
                    <strong>Resgate aplicado:</strong> {s.rescue_details || "Sim (sem detalhes adicionais)"}
                  </div>
                )}

                {s.notes && (
                  <p className="text-sm text-ink-muted whitespace-pre-line">{s.notes}</p>
                )}
              </article>
            );
          })}
          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadSeizures(seizures.length, true)}
                className="px-5 py-2.5 rounded-xl border border-border bg-surface hover:bg-surface-muted disabled:opacity-60 text-sm font-semibold text-ink cursor-pointer"
              >
                {loadingMore ? "Carregando..." : "Carregar mais registros"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
