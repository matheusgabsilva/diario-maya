import { useEffect, useMemo, useState } from "react";
import { Download, Printer, Share2, Copy, Check, Trash2, Link2, MessageCircle } from "lucide-react";
import { HelpPanel, HelpToggleButton, useHelpToggle } from "../components/HelpTip.tsx";
import { ReportSheet } from "../components/ReportSheet.tsx";
import { ErrorCard } from "../components/StatusViews.tsx";
import { apiFetch } from "../lib/api.ts";
import { formatDate, toLocalDateInput, whatsappShareHref } from "../lib/format.ts";
import { buildMonthlyChart, computeSeizurePatterns } from "../lib/patterns.ts";
import type { ReportData, VetShareLink } from "../types.ts";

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
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [error, setError] = useState("");

  // Compartilhamento com veterinário
  const [shares, setShares] = useState<VetShareLink[]>([]);
  const [shareDays, setShareDays] = useState(7);
  const [shareLabel, setShareLabel] = useState("");
  const [creatingShare, setCreatingShare] = useState(false);
  const [latestShareUrl, setLatestShareUrl] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const shareHelp = useHelpToggle();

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

  async function loadShares() {
    try {
      const res = await apiFetch<{ shares: VetShareLink[] }>("/api/report/shares");
      setShares(res.shares);
    } catch {
      // Falha silenciosa ao listar links secundários
    }
  }

  useEffect(() => {
    void loadReport(from, to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  useEffect(() => {
    void loadShares();
  }, []);

  const monthlyChart = useMemo(
    () => (report ? buildMonthlyChart(report.seizures, report.medicationChanges) : []),
    [report]
  );

  const patterns = useMemo(
    () => (report ? computeSeizurePatterns(report.seizures) : { topTriggers: [], timeOfDay: [] }),
    [report]
  );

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

  async function handleCreateShare() {
    if (creatingShare) return;
    setCreatingShare(true);
    setError("");
    try {
      const res = await apiFetch<{ share: VetShareLink; token: string }>("/api/report/share", {
        method: "POST",
        body: JSON.stringify({
          label: shareLabel.trim(),
          from,
          to,
          includeWeights,
          includeExams,
          expiresInDays: shareDays,
        }),
      });
      const fullUrl = `${window.location.origin}/?vet=${encodeURIComponent(res.token)}`;
      setLatestShareUrl(fullUrl);
      setShareLabel("");
      setCopiedUrl(false);
      await loadShares();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar link de compartilhamento.");
    } finally {
      setCreatingShare(false);
    }
  }

  async function handleCopyLatest() {
    if (!latestShareUrl) return;
    try {
      await navigator.clipboard.writeText(latestShareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback: usuário copia manualmente do input
    }
  }

  async function handleRevokeShare(id: number) {
    try {
      await apiFetch(`/api/report/shares/${id}`, { method: "DELETE" });
      await loadShares();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao revogar link.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Barra de controle (oculta na impressão) */}
      <section className="no-print bg-surface border border-border rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-ink">Relatório para o Veterinário</h1>
            <p className="text-sm text-ink-muted">
              Filtre o período, baixe o prontuário em PDF ou gere um link temporário para a consulta
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                if (!report || generatingPdf) return;
                setGeneratingPdf(true);
                try {
                  const { downloadReportPdf } = await import("../lib/pdf.ts");
                  downloadReportPdf(report, monthlyChart, { includeWeights, includeExams });
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erro ao gerar PDF.");
                } finally {
                  setGeneratingPdf(false);
                }
              }}
              disabled={loading || !report || generatingPdf}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-semibold px-5 py-2.5 text-sm cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {generatingPdf ? "Gerando PDF..." : "Baixar PDF"}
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

        {/* Compartilhamento com Veterinário */}
        <div className="pt-4 border-t border-border space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Share2 className="w-4 h-4 text-primary" />
              <span className="text-sm font-semibold text-ink">
                Link temporário somente leitura para o Veterinário
              </span>
              <HelpToggleButton
                open={shareHelp.open}
                onToggle={shareHelp.toggle}
                controlsId={shareHelp.id}
                label="Como funciona o link temporário para o veterinário?"
              />
            </div>
          </div>

          {shareHelp.open && (
            <HelpPanel id={shareHelp.id}>
              O veterinário abre o prontuário direto no navegador, <strong>sem precisar de login ou PIN</strong>, apenas para leitura (não consegue alterar nem apagar nenhum dado). O link expira automaticamente no prazo escolhido ou pode ser revogado a qualquer momento abaixo.
            </HelpPanel>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={shareLabel}
              onChange={(e) => setShareLabel(e.target.value)}
              placeholder="Identificação (ex.: Consulta Neuro)"
              maxLength={80}
              className="sm:col-span-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
            />
            <select
              value={shareDays}
              onChange={(e) => setShareDays(Number(e.target.value))}
              aria-label="Validade do link"
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink"
            >
              <option value={1}>Válido por 1 dia</option>
              <option value={7}>Válido por 7 dias</option>
              <option value={15}>Válido por 15 dias</option>
              <option value={30}>Válido por 30 dias</option>
            </select>
            <button
              type="button"
              disabled={creatingShare}
              onClick={() => void handleCreateShare()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary-soft hover:bg-primary/15 disabled:opacity-50 text-primary text-xs font-semibold px-3 py-2 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              {creatingShare ? "Gerando..." : "Gerar link"}
            </button>
          </div>

          {latestShareUrl && (
            <div className="rounded-xl bg-success-soft border border-success/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <input
                type="text"
                readOnly
                value={latestShareUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Link gerado para o veterinário"
                className="flex-1 bg-surface border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink"
              />
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyLatest()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-success text-white text-xs font-semibold px-3 py-1.5 cursor-pointer"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedUrl ? "Copiado!" : "Copiar link"}
                </button>
                <a
                  href={whatsappShareHref(
                    `Olá! Segue o link temporário do diário clínico da ${report?.profile.name ?? "Maya"}: ${latestShareUrl}`,
                    report?.profile.vet_phone
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-success/40 bg-surface hover:bg-success/10 text-success text-xs font-semibold px-3 py-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Enviar no WhatsApp
                </a>
              </div>
            </div>
          )}

          {shares.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Links ativos ({shares.length})
              </div>
              <ul className="divide-y divide-border rounded-xl border border-border px-3">
                {shares.map((sh) => (
                  <li key={sh.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-ink">
                        {sh.label || "Prontuário compartilhado"}
                      </span>
                      <span className="text-ink-muted">
                        {" "}· expira em {formatDate(sh.expires_at.slice(0, 10))} · por {sh.created_by_name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeShare(sh.id)}
                      title="Revogar link"
                      aria-label="Revogar link"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger-soft cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
        <ReportSheet
          report={report}
          monthlyChart={monthlyChart}
          patterns={patterns}
          includeWeights={includeWeights}
          includeExams={includeExams}
        />
      )}
    </div>
  );
}
