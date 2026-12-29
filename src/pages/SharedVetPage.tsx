import { useEffect, useMemo, useState } from "react";
import { Download, Printer, ShieldCheck } from "lucide-react";
import { ReportSheet } from "../components/ReportSheet.tsx";
import { ErrorCard } from "../components/StatusViews.tsx";
import { apiFetch } from "../lib/api.ts";
import { formatDate } from "../lib/format.ts";
import { buildMonthlyChart, computeSeizurePatterns } from "../lib/patterns.ts";
import type { ReportData } from "../types.ts";

interface SharedResponse {
  share: {
    label: string;
    expiresAt: string;
    includeWeights: boolean;
    includeExams: boolean;
  };
  report: ReportData;
}

export function SharedVetPage({ token }: { token: string }) {
  const [data, setData] = useState<SharedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [generatingPdf, setGeneratingPdf] = useState(false);

  async function loadShared() {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<SharedResponse>(`/api/shared/${encodeURIComponent(token)}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o prontuário compartilhado.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadShared();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const monthlyChart = useMemo(
    () => (data ? buildMonthlyChart(data.report.seizures, data.report.medicationChanges) : []),
    [data]
  );

  const patterns = useMemo(
    () => (data ? computeSeizurePatterns(data.report.seizures) : { topTriggers: [], timeOfDay: [] }),
    [data]
  );

  return (
    <div className="min-h-screen bg-canvas text-ink py-6 px-4">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="no-print bg-surface border border-border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/maya-logo.png" alt="Maya" className="w-10 h-10 object-contain shrink-0" />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <ShieldCheck className="w-4 h-4" />
                Acesso Somente Leitura para Veterinário
              </div>
              <h1 className="text-base sm:text-lg font-bold text-ink">
                {data?.share.label || `Prontuário — ${data?.report.profile.name ?? "Maya"}`}
              </h1>
              {data?.share.expiresAt && (
                <p className="text-xs text-ink-muted">
                  Válido até {formatDate(data.share.expiresAt.slice(0, 10))}
                </p>
              )}
            </div>
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={generatingPdf}
                onClick={async () => {
                  if (generatingPdf) return;
                  setGeneratingPdf(true);
                  try {
                    const { downloadReportPdf } = await import("../lib/pdf.ts");
                    downloadReportPdf(data.report, monthlyChart, {
                      includeWeights: data.share.includeWeights,
                      includeExams: data.share.includeExams,
                    });
                  } finally {
                    setGeneratingPdf(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-semibold px-4 py-2 text-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {generatingPdf ? "Gerando PDF..." : "Baixar PDF"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-ink font-semibold px-4 py-2 text-sm cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Imprimir
              </button>
            </div>
          )}
        </div>

        {loading && <div className="h-64 rounded-2xl bg-surface border border-border animate-pulse" />}

        {error && !loading && <ErrorCard message={error} onRetry={() => void loadShared()} />}

        {data && !loading && (
          <ReportSheet
            report={data.report}
            monthlyChart={monthlyChart}
            patterns={patterns}
            includeWeights={data.share.includeWeights}
            includeExams={data.share.includeExams}
          />
        )}
      </div>
    </div>
  );
}
