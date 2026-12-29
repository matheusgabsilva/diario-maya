import { useEffect, useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { ErrorCard } from "../components/StatusViews.tsx";
import { apiFetch } from "../lib/api.ts";
import {
  CHANGE_TYPE_LABELS,
  EXAM_KIND_LABELS,
  SEIZURE_TYPE_LABELS,
  formatDate,
  formatDateTime,
  safeExternalUrl,
  toLocalDateInput,
} from "../lib/format.ts";
import { downloadReportPdf } from "../lib/pdf.ts";
import type { ReportData } from "../types.ts";

function daysAgoInput(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toLocalDateInput(d);
}

function firstDayOfMonthInput(): string {
  const d = new Date();
  d.setDate(1);
  return toLocalDateInput(d);
}

export function ReportPage() {
  const [from, setFrom] = useState(daysAgoInput(30));
  const [to, setTo] = useState(toLocalDateInput());
  const [includeWeights, setIncludeWeights] = useState(true);
  const [includeExams, setIncludeExams] = useState(true);
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadReport(nextFrom = from, nextTo = to) {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (nextFrom) params.set("from", nextFrom);
    if (nextTo) params.set("to", nextTo);

    try {
      const data = await apiFetch<ReportData>(`/api/report?${params.toString()}`);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar relatório.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport(from, to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const monthlyChart = useMemo(() => {
    if (!report) return [];
    const buckets = new Map<string, { label: string; count: number; prolonged: number }>();
    const asc = [...report.seizures].sort(
      (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
    );
    for (const s of asc) {
      const d = new Date(s.occurred_at);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit" }).format(d);
      const curr = buckets.get(key) ?? { label, count: 0, prolonged: 0 };
      curr.count += 1;
      if (s.alerts.prolonged) curr.prolonged += 1;
      buckets.set(key, curr);
    }
    return Array.from(buckets.values());
  }, [report]);

  const todayStr = toLocalDateInput();
  const presets = [
    { label: "Últimos 30 dias", from: daysAgoInput(30), to: todayStr },
    { label: "Últimos 90 dias", from: daysAgoInput(90), to: todayStr },
    { label: "Este mês", from: firstDayOfMonthInput(), to: todayStr },
    { label: "Todo o histórico", from: "", to: "" },
  ];

  function applyPreset(presetFrom: string, presetTo: string) {
    setFrom(presetFrom);
    setTo(presetTo);
  }

  return (
    <div className="space-y-5">
      {/* Barra de controle (oculta na impressão) */}
      <section className="no-print bg-surface border border-border rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-ink">Relatório para o Veterinário</h1>
            <p className="text-sm text-ink-muted">
              Filtre o período e clique em Imprimir / Salvar PDF para gerar o prontuário em A4
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!report) return;
                try {
                  downloadReportPdf(report, monthlyChart, { includeWeights, includeExams });
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erro ao gerar PDF.");
                }
              }}
              disabled={loading || !report}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-semibold px-5 py-2.5 text-sm cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Baixar PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={loading || !report}
              className="hidden sm:inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface hover:bg-surface-muted disabled:opacity-50 text-ink font-semibold px-4 py-2.5 text-sm cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const active = from === preset.from && to === preset.to;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(preset.from, preset.to)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? "bg-primary-soft border-primary text-primary font-semibold"
                    : "border-border bg-surface hover:bg-surface-muted text-ink"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="rep-from" className="block text-xs font-medium text-ink-muted mb-1">
              Data inicial
            </label>
            <input
              id="rep-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label htmlFor="rep-to" className="block text-xs font-medium text-ink-muted mb-1">
              Data final
            </label>
            <input
              id="rep-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeWeights}
              onChange={(e) => setIncludeWeights(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            Incluir histórico de peso
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-ink py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeExams}
              onChange={(e) => setIncludeExams(e.target.checked)}
              className="w-4 h-4 rounded"
            />
            Incluir exames e consultas
          </label>
        </div>
      </section>

      {error && (
        <div className="no-print">
          <ErrorCard message={error} onRetry={() => void loadReport(from, to)} />
        </div>
      )}

      {error && !report ? null : loading || !report ? (
        <div className="h-64 rounded-2xl bg-surface border border-border animate-pulse" />
      ) : (
        <div className="print-sheet bg-surface border border-border rounded-2xl p-6 sm:p-8 space-y-6">
          {report.limits &&
            (report.limits.seizures.truncated ||
              report.limits.medicationChanges.truncated ||
              report.limits.weights.truncated ||
              report.limits.exams.truncated) && (
              <div className="no-print rounded-xl bg-warning-soft border border-warning/30 px-4 py-2.5 text-xs text-warning">
                Parte do histórico atingiu o limite seguro de exibição para este período. Reduza o intervalo de datas para ver todos os registros.
              </div>
            )}
          {/* Cabeçalho do Prontuário */}
          <header className="border-b border-border pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-ink">
                Prontuário de Acompanhamento — {report.profile.name}
              </h2>
              <p className="text-sm text-ink-muted mt-0.5">
                {[
                  report.profile.breed,
                  report.profile.birth_date ? `Nasc.: ${formatDate(report.profile.birth_date)}` : "",
                  (report.latestWeight ?? report.weights[0])
                    ? `Último peso: ${(report.latestWeight ?? report.weights[0]).weight_kg.toFixed(1)} kg`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {report.profile.allergies && (
                <p className="text-xs text-danger mt-1 font-medium">
                  Alergias / restrições: {report.profile.allergies}
                </p>
              )}
            </div>

            <div className="text-xs text-ink-muted sm:text-right space-y-0.5 shrink-0">
              <div>
                <strong className="text-ink">Período:</strong>{" "}
                {report.period.from ? formatDate(report.period.from) : "Início"} até{" "}
                {report.period.to ? formatDate(report.period.to) : "Hoje"}
              </div>
              <div>
                <strong className="text-ink">Gerado em:</strong> {formatDateTime(report.generatedAt)}
              </div>
              {report.profile.vet_name && (
                <div>
                  <strong className="text-ink">Veterinário:</strong> {report.profile.vet_name}
                </div>
              )}
            </div>
          </header>

          {/* Resumo Numérico */}
          <section className="print-break-avoid space-y-2.5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
              Resumo do Período
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-border p-3">
                <div className="text-xs text-ink-muted">Total de crises</div>
                <div className="font-mono text-xl font-bold text-ink tabular-nums">
                  {report.summary.totalSeizures}
                </div>
              </div>
              <div className="rounded-xl border border-border p-3">
                <div className="text-xs text-ink-muted">Duração média</div>
                <div className="font-mono text-xl font-bold text-ink tabular-nums">
                  {report.summary.avgDurationMin !== null ? `${report.summary.avgDurationMin} min` : "—"}
                </div>
              </div>
              <div className="rounded-xl border border-border p-3">
                <div className="text-xs text-ink-muted">Intervalo médio</div>
                <div className="font-mono text-xl font-bold text-ink tabular-nums">
                  {report.summary.avgIntervalDays !== null ? `${report.summary.avgIntervalDays} d` : "—"}
                </div>
              </div>
              <div className="rounded-xl border border-border p-3">
                <div className="text-xs text-ink-muted">Alertas (&gt;5m / cluster)</div>
                <div className="font-mono text-xl font-bold text-ink tabular-nums">
                  {report.summary.prolongedCount} / {report.summary.clusterCount}
                </div>
              </div>
            </div>
          </section>

          {/* Gráfico simples de evolução mensal */}
          {monthlyChart.length > 0 && (
            <section className="print-break-avoid space-y-2.5">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
                Frequência Mensal no Período
              </h3>
              <div className="rounded-xl border border-border p-4">
                <div className="flex items-end gap-3 h-36 pt-4">
                  {(() => {
                    const maxCount = Math.max(...monthlyChart.map((b) => b.count), 1);
                    return monthlyChart.map((b) => {
                      const heightPct = Math.max(12, Math.round((b.count / maxCount) * 100));
                      const fillColor = b.prolonged > 0 ? "var(--color-danger)" : "var(--color-primary)";
                      return (
                        <div key={b.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                            {b.count}
                          </span>
                          <div className="w-full max-w-12 flex items-end" style={{ height: `${heightPct}%` }}>
                            <svg
                              viewBox="0 0 48 100"
                              preserveAspectRatio="none"
                              className="w-full h-full rounded-t-md print-color-exact"
                              aria-label={`${b.label}: ${b.count} crise(s)`}
                              role="img"
                            >
                              <rect x="0" y="0" width="48" height="100" rx="6" ry="6" fill={fillColor} />
                            </svg>
                          </div>
                          <span className="text-[11px] font-medium text-ink-muted">{b.label}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </section>
          )}

          {/* Tratamento Vigente & Ajustes no Período */}
          <section className="print-break-avoid grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
                Medicações Contínuas Atuais
              </h3>
              {report.activeMedications.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhuma medicação contínua registrada.</p>
              ) : (
                <ul className="border border-border rounded-xl divide-y divide-border text-sm">
                  {report.activeMedications.map((m) => (
                    <li key={m.id} className="px-3.5 py-2.5 flex items-baseline justify-between gap-2">
                      <div>
                        <span className="font-semibold text-ink">{m.name}</span>
                        {m.schedule_text && (
                          <span className="block text-xs text-ink-muted">{m.schedule_text}</span>
                        )}
                      </div>
                      <span className="font-mono text-xs font-semibold text-ink shrink-0">{m.dosage}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
                Ajustes de Dose no Período
              </h3>
              {report.medicationChanges.length === 0 ? (
                <p className="text-sm text-ink-muted">Sem ajustes de dose no intervalo selecionado.</p>
              ) : (
                <ul className="border border-border rounded-xl divide-y divide-border text-sm">
                  {report.medicationChanges.map((ch) => (
                    <li key={ch.id} className="px-3.5 py-2.5">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-ink">
                          {ch.medication_name} ({CHANGE_TYPE_LABELS[ch.change_type]})
                        </span>
                        <span className="font-mono text-xs text-ink-muted">{formatDate(ch.changed_at)}</span>
                      </div>
                      <div className="text-xs text-ink-muted">
                        {ch.previous_dosage ? `${ch.previous_dosage} → ` : ""}
                        {ch.new_dosage}
                        {ch.reason ? ` · ${ch.reason}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Histórico Cronológico de Crises */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
              Registro Detalhado de Crises ({report.seizures.length})
            </h3>
            {report.seizures.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhuma crise registrada no período.</p>
            ) : (
              <div className="space-y-2.5">
                {report.seizures.map((s) => (
                  <div
                    key={s.id}
                    className="print-break-avoid rounded-xl border border-border p-3.5 text-sm space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-ink tabular-nums">
                          {formatDateTime(s.occurred_at)}
                        </span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-surface-muted text-ink">
                          {s.duration_minutes ? `${s.duration_minutes} min` : s.duration_bucket}
                        </span>
                        <span className="font-medium text-ink">
                          {SEIZURE_TYPE_LABELS[s.seizure_type]}
                        </span>
                        {s.alerts.prolonged && (
                          <span className="text-xs font-semibold text-danger">[&gt; 5 min]</span>
                        )}
                        {s.alerts.cluster24h && (
                          <span className="text-xs font-semibold text-warning">[Cluster 24h]</span>
                        )}
                      </div>
                      <span className="text-xs text-ink-muted">Por: {s.recorded_by_name}</span>
                    </div>

                    {s.signs.length > 0 && (
                      <div className="text-xs text-ink">
                        <strong>Sinais:</strong> {s.signs.join(", ")}
                      </div>
                    )}
                    {(s.triggers.length > 0 || s.pre_ictal) && (
                      <div className="text-xs text-ink-muted">
                        <strong>Antes:</strong> {s.triggers.join(", ")}
                        {s.triggers.length > 0 && s.pre_ictal ? " — " : ""}
                        {s.pre_ictal}
                      </div>
                    )}
                    {(s.post_ictal || s.recovery_minutes !== null) && (
                      <div className="text-xs text-ink-muted">
                        <strong>Depois:</strong> {s.post_ictal}
                        {s.recovery_minutes !== null ? ` (~${s.recovery_minutes} min)` : ""}
                      </div>
                    )}
                    {s.rescue_given && (
                      <div className="text-xs text-warning font-medium">
                        <strong>Resgate aplicado:</strong> {s.rescue_details || "Sim"}
                      </div>
                    )}
                    {s.notes && <div className="text-xs text-ink-muted">Obs.: {s.notes}</div>}
                    {safeExternalUrl(s.video_url) && (
                      <div className="text-xs">
                        <strong>Vídeo:</strong>{" "}
                        <a href={safeExternalUrl(s.video_url)!} target="_blank" rel="noopener noreferrer" className="text-primary underline break-all">
                          {s.video_url}
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Peso e Exames opcionais */}
          {includeWeights && report.weights.length > 0 && (
            <section className="print-break-avoid space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
                Histórico Recente de Peso
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {report.weights.slice(0, 8).map((w) => (
                  <div key={w.id} className="rounded-lg border border-border px-3 py-2">
                    <div className="font-mono font-bold text-ink">{w.weight_kg.toFixed(1)} kg</div>
                    <div className="text-ink-muted">{formatDate(w.measured_at)}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {includeExams && report.exams.length > 0 && (
            <section className="print-break-avoid space-y-2">
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
                Consultas e Exames Recentes
              </h3>
              <ul className="border border-border rounded-xl divide-y divide-border text-xs">
                {report.exams.slice(0, 12).map((ex) => (
                  <li key={ex.id} className="px-3.5 py-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {EXAM_KIND_LABELS[ex.kind]}: {ex.title}
                      </span>
                      <span className="font-mono text-ink-muted">{formatDate(ex.event_date)}</span>
                    </div>
                    {ex.vet_notes && <div className="text-ink-muted">{ex.vet_notes}</div>}
                    {safeExternalUrl(ex.file_url) && (
                      <div>
                        <a href={safeExternalUrl(ex.file_url)!} target="_blank" rel="noopener noreferrer" className="text-primary underline break-all">
                          {ex.file_url}
                        </a>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
