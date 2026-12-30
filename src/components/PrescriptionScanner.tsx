import { useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
import { toLocalDateInput } from "../lib/format.ts";
import { parseReminderTimesInput } from "../lib/reminders.ts";

interface ScannedMedDraft {
  checked: boolean;
  name: string;
  dosage: string;
  schedule_text: string;
  notes: string;
}

interface PrescriptionScannerProps {
  onSaved: (count: number) => void | Promise<void>;
  onError: (msg: string) => void;
}

export function PrescriptionScanner({ onSaved, onError }: PrescriptionScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [drafts, setDrafts] = useState<ScannedMedDraft[] | null>(null);
  const [batchId, setBatchId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    onError("");
    setScanning(true);
    setDrafts(null);
    setBatchId("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/medications/scan", {
        method: "POST",
        body: formData,
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => ({}))) as {
        medications?: Array<{ name: string; dosage: string; schedule_text: string; notes: string }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Não foi possível ler a receita.");
      }
      const meds = json.medications ?? [];
      if (meds.length === 0) {
        onError("Nenhum medicamento legível foi encontrado nessa imagem/PDF. Tente uma foto mais nítida ou adicione manualmente.");
        return;
      }
      const generatedId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `batch-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      setBatchId(generatedId);
      setDrafts(meds.map((m) => ({ ...m, checked: true })));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao analisar receita.");
    } finally {
      setScanning(false);
    }
  }

  async function handleSaveSelected() {
    if (!drafts) return;
    const selected = drafts.filter((d) => d.checked && d.name.trim());
    if (selected.length === 0) {
      onError("Selecione pelo menos um medicamento para salvar.");
      return;
    }

    onError("");
    setSaving(true);
    try {
      const today = toLocalDateInput();
      const res = await apiFetch<{ ok: boolean; count: number; duplicated?: boolean }>(
        "/api/medications/batch",
        {
          method: "POST",
          body: JSON.stringify({
            batchId: batchId || `batch-${Date.now()}`,
            medications: selected.map((item) => ({
              name: item.name.trim(),
              dosage: item.dosage.trim() || "Conforme receita",
              schedule_text: item.schedule_text.trim(),
              reminder_times: parseReminderTimesInput(item.schedule_text),
              notes: item.notes.trim(),
              started_at: today,
              reason: "Importado via leitura de receita (IA)",
            })),
          }),
        }
      );
      setDrafts(null);
      setBatchId("");
      await onSaved(res.count);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao salvar medicamentos.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <button
        type="button"
        disabled={scanning}
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft hover:bg-primary/15 disabled:opacity-60 text-primary text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5" />
        {scanning ? "Lendo receita..." : "Ler receita (IA)"}
      </button>

      {drafts && (
        <div className="w-full rounded-xl border border-primary/30 bg-primary-soft/40 p-3.5 space-y-3 mt-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-primary">Revise os medicamentos encontrados</div>
              <p className="text-[11px] text-ink-muted">
                Confira nome, dose e horário contra a receita original antes de salvar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDrafts(null)}
              aria-label="Descartar leitura"
              className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-2">
            {drafts.map((draft, idx) => (
              <div key={idx} className="rounded-lg bg-surface border border-border p-2.5 space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.checked}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev ? prev.map((it, i) => (i === idx ? { ...it, checked: e.target.checked } : it)) : prev
                      )
                    }
                    className="w-4 h-4 rounded"
                  />
                  Incluir este medicamento
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev ? prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)) : prev
                      )
                    }
                    placeholder="Nome"
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={draft.dosage}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev ? prev.map((it, i) => (i === idx ? { ...it, dosage: e.target.value } : it)) : prev
                      )
                    }
                    placeholder="Dose"
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={draft.schedule_text}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev ? prev.map((it, i) => (i === idx ? { ...it, schedule_text: e.target.value } : it)) : prev
                      )
                    }
                    placeholder="Horários / frequência"
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={draft.notes}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev ? prev.map((it, i) => (i === idx ? { ...it, notes: e.target.value } : it)) : prev
                      )
                    }
                    placeholder="Observações"
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrafts(null)}
              className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSelected()}
              className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              {saving ? "Salvando..." : "Salvar selecionadas"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
