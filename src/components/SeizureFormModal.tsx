import { useEffect, useRef, useState } from "react";
import { X, Save, AlertTriangle, HelpCircle } from "lucide-react";
import { ApiError, apiFetch } from "../lib/api.ts";
import { enqueueOfflineSeizure } from "../lib/offlineQueue.ts";
import {
  DURATION_BUCKETS,
  OBSERVED_SIGNS_OPTIONS,
  SEIZURE_TYPE_DESCRIPTIONS,
  SEIZURE_TYPE_LABELS,
  TRIGGER_OPTIONS,
  toLocalDateTimeInput,
} from "../lib/format.ts";
import type { DurationBucket, Seizure, SeizureType } from "../types.ts";

interface SeizureFormModalProps {
  initial?: Seizure | null;
  onClose: () => void;
  onSaved: (seizure: Seizure) => void;
  onQueued?: () => void;
}

export function SeizureFormModal({ initial, onClose, onSaved, onQueued }: SeizureFormModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [occurredAt, setOccurredAt] = useState(
    initial ? initial.occurred_at.slice(0, 16) : toLocalDateTimeInput()
  );
  const [durationBucket, setDurationBucket] = useState<DurationBucket>(
    initial?.duration_bucket ?? "1-2 min"
  );
  const [durationMinutes, setDurationMinutes] = useState<string>(
    initial?.duration_minutes !== null && initial?.duration_minutes !== undefined
      ? String(initial.duration_minutes)
      : ""
  );
  const [seizureType, setSeizureType] = useState<SeizureType>(
    initial?.seizure_type ?? "generalizada"
  );
  const [signs, setSigns] = useState<string[]>(initial?.signs ?? []);
  const [triggers, setTriggers] = useState<string[]>(initial?.triggers ?? []);
  const [preIctal, setPreIctal] = useState(initial?.pre_ictal ?? "");
  const [postIctal, setPostIctal] = useState(initial?.post_ictal ?? "");
  const [recoveryMinutes, setRecoveryMinutes] = useState<string>(
    initial?.recovery_minutes !== null && initial?.recovery_minutes !== undefined
      ? String(initial.recovery_minutes)
      : ""
  );
  const [rescueGiven, setRescueGiven] = useState(initial?.rescue_given ?? false);
  const [rescueDetails, setRescueDetails] = useState(initial?.rescue_details ?? "");
  const [videoUrl, setVideoUrl] = useState(initial?.video_url ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [openTypeHelp, setOpenTypeHelp] = useState<SeizureType[]>([]);

  function toggleTypeHelp(type: SeizureType) {
    setOpenTypeHelp((prev) => (prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type]));
  }

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const container = modalRef.current;
    const focusables = container?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    focusables?.[0]?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && container) {
        const items = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  function toggleItem(list: string[], setList: (next: string[]) => void, value: string) {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  const isProlonged =
    durationBucket === "> 5 min" || (durationMinutes !== "" && Number(durationMinutes) > 5);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);

    const payload = {
      occurred_at: occurredAt,
      duration_bucket: durationBucket,
      duration_minutes: durationMinutes.trim() === "" ? null : Number(durationMinutes),
      seizure_type: seizureType,
      signs,
      triggers,
      pre_ictal: preIctal,
      post_ictal: postIctal,
      recovery_minutes: recoveryMinutes.trim() === "" ? null : Number(recoveryMinutes),
      rescue_given: rescueGiven,
      rescue_details: rescueGiven ? rescueDetails : "",
      video_url: videoUrl,
      notes,
    };

    try {
      const res = initial
        ? await apiFetch<{ seizure: Seizure }>(`/api/seizures/${initial.id}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ seizure: Seizure }>("/api/seizures", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      onSaved(res.seizure);
    } catch (err) {
      if (!initial && !(err instanceof ApiError)) {
        enqueueOfflineSeizure(payload);
        onQueued?.();
        return;
      }
      setError(err instanceof Error ? err.message : "Erro ao salvar registro.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-ink/45 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seizure-modal-title"
    >
      <div
        ref={modalRef}
        className="w-full sm:max-w-2xl max-h-[92vh] bg-surface border border-border rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-surface">
          <div>
            <h2 id="seizure-modal-title" className="text-lg font-bold text-ink">
              {initial ? "Editar Registro de Crise" : "Registrar Crise"}
            </h2>
            <p className="text-xs text-ink-muted">
              Preenchimento rápido pós-crise — marque apenas o que você observou
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Data/Hora */}
          <div>
            <label htmlFor="sz-dt" className="block text-sm font-medium text-ink mb-1.5">
              Data e hora aproximada
            </label>
            <input
              id="sz-dt"
              type="datetime-local"
              required
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
              className="w-full sm:max-w-xs rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm font-mono text-ink"
            />
          </div>

          {/* Tipo de crise com ajuda clicável por opção */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span id="sz-type-label" className="text-sm font-medium text-ink">
                Tipo de crise
              </span>
              <span className="text-[11px] text-ink-muted">Toque em ? para ver a explicação</span>
            </div>
            <div role="radiogroup" aria-labelledby="sz-type-label" className="space-y-2">
              {(Object.keys(SEIZURE_TYPE_LABELS) as SeizureType[]).map((key) => {
                const active = seizureType === key;
                const helpOpen = openTypeHelp.includes(key);
                return (
                  <div
                    key={key}
                    className={`rounded-xl border transition-colors ${
                      active
                        ? "bg-primary-soft/60 border-primary"
                        : "bg-surface border-border hover:bg-surface-muted/50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSeizureType(key)}
                        className="flex-1 flex items-center gap-2.5 text-left px-3.5 py-2.5 text-sm cursor-pointer"
                      >
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            active ? "border-primary" : "border-ink-muted/50"
                          }`}
                          aria-hidden="true"
                        >
                          {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                        </span>
                        <span className={active ? "font-semibold text-primary" : "font-medium text-ink"}>
                          {SEIZURE_TYPE_LABELS[key]}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleTypeHelp(key)}
                        aria-expanded={helpOpen}
                        aria-controls={`sz-type-help-${key}`}
                        aria-label={`Explicação sobre ${SEIZURE_TYPE_LABELS[key]}`}
                        title="Ver explicação"
                        className={`mr-2 inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                          helpOpen
                            ? "bg-primary text-white border-primary"
                            : active
                              ? "bg-surface/80 text-primary border-primary/30 hover:bg-surface"
                              : "bg-surface-muted/70 text-ink-muted border-border hover:text-ink hover:bg-surface-muted"
                        }`}
                      >
                        <HelpCircle className="w-4 h-4" />
                      </button>
                    </div>
                    {helpOpen && (
                      <div
                        id={`sz-type-help-${key}`}
                        className={`px-3.5 pb-3 pt-2 text-xs leading-relaxed border-t ${
                          active
                            ? "border-primary/20 text-ink"
                            : "border-border text-ink-muted bg-surface-muted/40 rounded-b-xl"
                        }`}
                      >
                        {SEIZURE_TYPE_DESCRIPTIONS[key]}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Duração manual */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink">Duração aproximada</span>
              <div className="flex items-center gap-1.5">
                <label htmlFor="sz-min" className="text-xs text-ink-muted">
                  Exata (min):
                </label>
                <input
                  id="sz-min"
                  type="number"
                  step="0.5"
                  min="0"
                  max="240"
                  placeholder="opcional"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className="w-24 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-mono text-ink"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DURATION_BUCKETS.map((bucket) => {
                const active = durationBucket === bucket;
                const danger = bucket === "> 5 min";
                return (
                  <button
                    key={bucket}
                    type="button"
                    onClick={() => setDurationBucket(bucket)}
                    className={`py-2.5 px-3 rounded-xl border text-sm font-medium font-mono transition-colors cursor-pointer ${
                      active
                        ? danger
                          ? "bg-danger-soft border-danger text-danger"
                          : "bg-primary-soft border-primary text-primary"
                        : "bg-surface border-border text-ink hover:bg-surface-muted"
                    }`}
                  >
                    {bucket}
                  </button>
                );
              })}
            </div>
            {isProlonged && (
              <div className="flex items-start gap-2 rounded-xl bg-danger-soft border border-danger/25 px-3.5 py-2.5 text-xs text-danger">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Crises acima de 5 minutos exigem atenção veterinária imediata. Consulte o protocolo de resgate ou ligue para a clínica 24h.
                </span>
              </div>
            )}
          </div>

          {/* Sinais observados */}
          <div>
            <span className="block text-sm font-medium text-ink mb-2">Sinais observados</span>
            <div className="flex flex-wrap gap-2">
              {OBSERVED_SIGNS_OPTIONS.map((sign) => {
                const selected = signs.includes(sign);
                return (
                  <button
                    key={sign}
                    type="button"
                    onClick={() => toggleItem(signs, setSigns, sign)}
                    className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? "bg-primary-soft border-primary text-primary"
                        : "bg-surface border-border text-ink-muted hover:text-ink hover:bg-surface-muted"
                    }`}
                  >
                    {sign}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Antes da crise */}
          <div className="space-y-2">
            <span className="block text-sm font-medium text-ink">Antes da crise (contexto / gatilhos)</span>
            <div className="flex flex-wrap gap-2">
              {TRIGGER_OPTIONS.map((trig) => {
                const selected = triggers.includes(trig);
                return (
                  <button
                    key={trig}
                    type="button"
                    onClick={() => toggleItem(triggers, setTriggers, trig)}
                    className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? "bg-warning-soft border-warning/60 text-warning"
                        : "bg-surface border-border text-ink-muted hover:text-ink hover:bg-surface-muted"
                    }`}
                  >
                    {trig}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={preIctal}
              onChange={(e) => setPreIctal(e.target.value)}
              placeholder="Detalhes do que ela fazia antes (opcional)"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/60"
            />
          </div>

          {/* Pós-crise */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="sz-post" className="block text-sm font-medium text-ink mb-1.5">
                Pós-crise (como ela ficou depois)
              </label>
              <input
                id="sz-post"
                type="text"
                value={postIctal}
                onChange={(e) => setPostIctal(e.target.value)}
                placeholder="Ex.: desorientada, muita sede, cansada"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/60"
              />
            </div>
            <div>
              <label htmlFor="sz-rec" className="block text-sm font-medium text-ink mb-1.5">
                Recuperação (min)
              </label>
              <input
                id="sz-rec"
                type="number"
                min="0"
                max="1440"
                value={recoveryMinutes}
                onChange={(e) => setRecoveryMinutes(e.target.value)}
                placeholder="Ex.: 15"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-mono text-ink"
              />
            </div>
          </div>

          {/* Medicação de resgate */}
          <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-2.5">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rescueGiven}
                onChange={(e) => setRescueGiven(e.target.checked)}
                className="w-4 h-4 rounded border-border"
              />
              <span className="text-sm font-medium text-ink">Aplicou medicação de resgate na hora?</span>
            </label>

            {rescueGiven && (
              <input
                type="text"
                value={rescueDetails}
                onChange={(e) => setRescueDetails(e.target.value)}
                placeholder="Qual medicamento, dose e horário (ex.: Diazepam retal 5mg às 14:22)"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/60"
              />
            )}
          </div>

          {/* Vídeo e Observações */}
          <div className="space-y-3">
            <div>
              <label htmlFor="sz-video" className="block text-sm font-medium text-ink mb-1.5">
                Link do vídeo (Google Drive, Fotos ou YouTube)
              </label>
              <input
                id="sz-video"
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/60"
              />
            </div>

            <div>
              <label htmlFor="sz-notes" className="block text-sm font-medium text-ink mb-1.5">
                Observações livres
              </label>
              <textarea
                id="sz-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Qualquer outro detalhe importante para o veterinário"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/60"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-danger-soft border border-danger/25 px-3.5 py-2.5 text-sm text-danger">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-border text-sm font-medium text-ink hover:bg-surface-muted transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "Salvando..." : "Salvar Registro"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
