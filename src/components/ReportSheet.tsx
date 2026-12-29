import {
  CHANGE_TYPE_LABELS,
  EXAM_KIND_LABELS,
  SEIZURE_TYPE_LABELS,
  formatDate,
  formatDateTime,
  safeExternalUrl,
} from "../lib/format.ts";
import type { MonthlyChartBucket, SeizurePatterns } from "../lib/patterns.ts";
import type { ReportData } from "../types.ts";

interface ReportSheetProps {
  report: ReportData;
  monthlyChart: MonthlyChartBucket[];
  patterns: SeizurePatterns;
  includeWeights: boolean;
  includeExams: boolean;
}

export function ReportSheet({
  report,
  monthlyChart,
  patterns,
  includeWeights,
  includeExams,
}: ReportSheetProps) {
  const monthsWithChanges = monthlyChart.filter((b) => b.changes.length > 0);

  return (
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

      {/* Gráfico mensal cruzado com ajustes de medicação */}
      {monthlyChart.length > 0 && (
        <section className="print-break-avoid space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold uppercase tracking-wide text-ink-muted">
              Frequência Mensal × Ajustes de Dose
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-primary inline-block print-color-exact" />
                Normal
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-danger inline-block print-color-exact" />
                Com crise &gt;5 min
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="px-1 rounded bg-warning-soft text-warning font-semibold">Aj.</span>
                Ajuste de medicação
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border p-4 space-y-3">
            <div className="flex items-end gap-3 h-40 pt-4">
              {(() => {
                const maxCount = Math.max(...monthlyChart.map((b) => b.count), 1);
                return monthlyChart.map((b) => {
                  const heightPct = Math.max(12, Math.round((b.count / maxCount) * 100));
                  const fillColor = b.prolonged > 0 ? "var(--color-danger)" : "var(--color-primary)";
                  return (
                    <div key={b.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      {b.changes.length > 0 && (
                        <span
                          title={b.changes
                            .map((c) => `${c.medication_name}: ${CHANGE_TYPE_LABELS[c.change_type]} (${c.new_dosage})`)
                            .join(" | ")}
                          className="px-1.5 py-0.5 rounded bg-warning-soft border border-warning/30 text-[10px] font-semibold text-warning print-color-exact"
                        >
                          {b.changes.length} aj.
                        </span>
                      )}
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

            {monthsWithChanges.length > 0 && (
              <div className="pt-2.5 border-t border-border text-xs text-ink-muted space-y-1">
                {monthsWithChanges.map((b) => (
                  <div key={b.key}>
                    <strong className="text-ink">{b.label}:</strong>{" "}
                    {b.changes
                      .map((c) => `${c.medication_name} (${CHANGE_TYPE_LABELS[c.change_type]} -> ${c.new_dosage})`)
                      .join(" · ")}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Padrões observados (Gatilhos + Horários de pico) */}
      {report.seizures.length > 0 && (
        <section className="print-break-avoid grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              Principais Gatilhos no Período
            </h3>
            {patterns.topTriggers.length === 0 ? (
              <p className="text-xs text-ink-muted">Nenhum gatilho marcado neste período.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {patterns.topTriggers.map((t) => (
                  <li key={t.name} className="flex items-center justify-between gap-2">
                    <span className="text-ink font-medium">{t.name}</span>
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-warning-soft text-warning">
                      {t.count}×
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-border p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              Distribuição por Período do Dia
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {patterns.timeOfDay.map((p) => (
                <div key={p.label} className="rounded-lg bg-surface-muted/60 px-2.5 py-2 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-ink">{p.label}</div>
                    <div className="text-[11px] text-ink-muted">{p.range}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold text-ink">{p.count}</div>
                    <div className="text-[10px] text-ink-muted">{p.pct}%</div>
                  </div>
                </div>
              ))}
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
                      {s.duration_minutes !== null && s.duration_minutes !== undefined
                        ? `${s.duration_minutes} min`
                        : s.duration_bucket}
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
                    <a
                      href={safeExternalUrl(s.video_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline break-all"
                    >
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
                    <a
                      href={safeExternalUrl(ex.file_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline break-all"
                    >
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
  );
}
