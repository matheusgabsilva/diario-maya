import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { HelpPanel, HelpToggleButton, useHelpToggle } from "./HelpTip.tsx";
import { apiFetch } from "../lib/api.ts";
import { MEDICATION_REMINDER_PRESETS, toLocalDateInput } from "../lib/format.ts";
import { parseReminderTimesInput } from "../lib/reminders.ts";
import type { Medication } from "../types.ts";

interface AddMedicationFormProps {
  onCreated: () => void | Promise<void>;
  onError: (msg: string) => void;
  onCancel?: () => void;
  submitLabel?: string;
  compact?: boolean;
}

export function AddMedicationForm({
  onCreated,
  onError,
  onCancel,
  submitLabel = "Salvar Medicação",
  compact = false,
}: AddMedicationFormProps) {
  const uid = useId();
  const [newMed, setNewMed] = useState({
    name: "",
    dosage: "",
    schedule_text: "",
    reminder_times_input: "",
    notes: "",
    started_at: toLocalDateInput(),
    reason: "",
  });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    onError("");
    setSaving(true);
    try {
      const reminder_times = parseReminderTimesInput(newMed.reminder_times_input);
      await apiFetch("/api/medications", {
        method: "POST",
        body: JSON.stringify({
          name: newMed.name,
          dosage: newMed.dosage,
          schedule_text: newMed.schedule_text,
          reminder_times,
          notes: newMed.notes,
          started_at: newMed.started_at,
          reason: newMed.reason,
        }),
      });
      setNewMed({
        name: "",
        dosage: "",
        schedule_text: "",
        reminder_times_input: "",
        notes: "",
        started_at: toLocalDateInput(),
        reason: "",
      });
      await onCreated();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao adicionar medicação.");
    } finally {
      setSaving(false);
    }
  }

  const inputCls = compact
    ? "w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
    : "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink";
  const labelCls = compact
    ? "block text-[11px] font-medium text-ink-muted mb-1"
    : "block text-xs font-medium text-ink-muted mb-1";

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={compact ? "rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-3" : "space-y-3"}
    >
      <div className={compact ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5" : "grid grid-cols-1 sm:grid-cols-3 gap-3"}>
        <div>
          <label htmlFor={`${uid}-name`} className={labelCls}>
            Nome do medicamento
          </label>
          <input
            id={`${uid}-name`}
            type="text"
            required
            value={newMed.name}
            onChange={(e) => setNewMed({ ...newMed, name: e.target.value })}
            placeholder="Ex.: Fenobarbital"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor={`${uid}-dosage`} className={labelCls}>
            Dose
          </label>
          <input
            id={`${uid}-dosage`}
            type="text"
            required
            value={newMed.dosage}
            onChange={(e) => setNewMed({ ...newMed, dosage: e.target.value })}
            placeholder="Ex.: 50 mg ou 1/2 comp."
            className={inputCls}
          />
        </div>
        {!compact && (
          <div>
            <label htmlFor={`${uid}-started`} className={labelCls}>
              Data de início
            </label>
            <input
              id={`${uid}-started`}
              type="date"
              required
              value={newMed.started_at}
              onChange={(e) => setNewMed({ ...newMed, started_at: e.target.value })}
              className={inputCls}
            />
          </div>
        )}
      </div>

      {compact ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label htmlFor={`${uid}-schedule`} className={labelCls}>
              Frequência / horário
            </label>
            <input
              id={`${uid}-schedule`}
              type="text"
              value={newMed.schedule_text}
              onChange={(e) => setNewMed({ ...newMed, schedule_text: e.target.value })}
              placeholder="Ex.: 12/12h"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor={`${uid}-started`} className={labelCls}>
              Data de início
            </label>
            <input
              id={`${uid}-started`}
              type="date"
              required
              value={newMed.started_at}
              onChange={(e) => setNewMed({ ...newMed, started_at: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>
      ) : null}

      <div className={compact ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5" : "grid grid-cols-1 sm:grid-cols-3 gap-3"}>
        {!compact && (
          <div>
            <label htmlFor={`${uid}-schedule`} className={labelCls}>
              Frequência / horário
            </label>
            <input
              id={`${uid}-schedule`}
              type="text"
              value={newMed.schedule_text}
              onChange={(e) => setNewMed({ ...newMed, schedule_text: e.target.value })}
              placeholder="Ex.: 12/12h"
              className={inputCls}
            />
          </div>
        )}
        <div>
          <label htmlFor={`${uid}-reminders`} className={labelCls}>
            Horários de lembrete (opcional)
          </label>
          <input
            id={`${uid}-reminders`}
            type="text"
            value={newMed.reminder_times_input}
            onChange={(e) => setNewMed({ ...newMed, reminder_times_input: e.target.value })}
            placeholder="Ex.: 08:00, 20:00"
            className={`${inputCls} font-mono`}
          />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {MEDICATION_REMINDER_PRESETS.slice(0, 3).map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  setNewMed((prev) => ({
                    ...prev,
                    reminder_times_input: preset.times.join(", "),
                    schedule_text: prev.schedule_text || preset.label.split(" ")[0],
                  }))
                }
                className="px-2 py-0.5 rounded-md border border-border bg-surface hover:bg-surface-muted text-[11px] text-ink-muted hover:text-ink cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor={`${uid}-notes`} className={labelCls}>
            Observações (opcional)
          </label>
          <input
            id={`${uid}-notes`}
            type="text"
            value={newMed.notes}
            onChange={(e) => setNewMed({ ...newMed, notes: e.target.value })}
            placeholder="Ex.: dar após comer"
            className={inputCls}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink cursor-pointer"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className={
            compact
              ? "px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              : "inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 cursor-pointer"
          }
        >
          {!compact && <Plus className="w-4 h-4" />}
          {saving ? "Salvando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}

interface MedicationAdjustFormProps {
  medication: Medication;
  onAdjusted: () => void | Promise<void>;
  onError: (msg: string) => void;
  onCancel?: () => void;
  compact?: boolean;
}

export function MedicationAdjustForm({
  medication,
  onAdjusted,
  onError,
  onCancel,
  compact = false,
}: MedicationAdjustFormProps) {
  const uid = useId();
  const adjustHelp = useHelpToggle();
  const [adjustForm, setAdjustForm] = useState({
    change_type: "ajuste" as "aumento" | "reducao" | "troca" | "suspensao" | "ajuste",
    new_dosage: medication.dosage,
    schedule_text: medication.schedule_text,
    reason: "",
    changed_at: toLocalDateInput(),
  });
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    onError("");
    setSaving(true);
    try {
      await apiFetch(`/api/medications/${medication.id}/adjust`, {
        method: "POST",
        body: JSON.stringify(adjustForm),
      });
      await onAdjusted();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Erro ao registrar ajuste.");
    } finally {
      setSaving(false);
    }
  }

  const inputCls = compact
    ? "w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
    : "w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink";
  const labelCls = "block text-[11px] font-medium text-ink-muted mb-1";

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="pt-2.5 border-t border-border space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">Registrar alteração de tratamento</span>
        <HelpToggleButton
          open={adjustHelp.open}
          onToggle={adjustHelp.toggle}
          controlsId={adjustHelp.id}
          label="Por que registrar o ajuste por aqui?"
        />
      </div>

      {adjustHelp.open && (
        <HelpPanel id={adjustHelp.id}>
          Registrar o ajuste por aqui (em vez de apagar e criar outro remédio) mantém o histórico na <strong>Linha do Tempo</strong> e marca automaticamente no <strong>gráfico mensal do relatório</strong> o mês em que a dose mudou — ajudando o veterinário a avaliar o efeito.
        </HelpPanel>
      )}

      <div className={compact ? "grid grid-cols-1 sm:grid-cols-2 gap-2" : "grid grid-cols-1 sm:grid-cols-4 gap-2.5"}>
        <div>
          <label htmlFor={`${uid}-type`} className={labelCls}>
            Tipo de alteração
          </label>
          <select
            id={`${uid}-type`}
            value={adjustForm.change_type}
            onChange={(e) =>
              setAdjustForm({
                ...adjustForm,
                change_type: e.target.value as typeof adjustForm.change_type,
              })
            }
            className={inputCls}
          >
            <option value="aumento">Aumento de dose</option>
            <option value="reducao">Redução de dose</option>
            <option value="ajuste">Ajuste de horário/dose</option>
            <option value="troca">Troca</option>
            <option value="suspensao">Suspensão</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${uid}-dosage`} className={labelCls}>
            Nova dose
          </label>
          <input
            id={`${uid}-dosage`}
            type="text"
            value={adjustForm.new_dosage}
            onChange={(e) => setAdjustForm({ ...adjustForm, new_dosage: e.target.value })}
            placeholder="Ex.: 75 mg"
            disabled={adjustForm.change_type === "suspensao"}
            className={`${inputCls} disabled:opacity-50`}
          />
        </div>
        <div>
          <label htmlFor={`${uid}-sched`} className={labelCls}>
            Frequência / horário
          </label>
          <input
            id={`${uid}-sched`}
            type="text"
            value={adjustForm.schedule_text}
            onChange={(e) => setAdjustForm({ ...adjustForm, schedule_text: e.target.value })}
            placeholder="Ex.: 12/12h"
            disabled={adjustForm.change_type === "suspensao"}
            className={`${inputCls} disabled:opacity-50`}
          />
        </div>
        <div>
          <label htmlFor={`${uid}-date`} className={labelCls}>
            Data da mudança
          </label>
          <input
            id={`${uid}-date`}
            type="date"
            required
            value={adjustForm.changed_at}
            onChange={(e) => setAdjustForm({ ...adjustForm, changed_at: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className={compact ? "sm:col-span-2" : "sm:col-span-3"}>
          <label htmlFor={`${uid}-reason`} className={labelCls}>
            Motivo (opcional)
          </label>
          <input
            id={`${uid}-reason`}
            type="text"
            value={adjustForm.reason}
            onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
            placeholder="Ex.: Orientação do neurologista após dosagem sérica"
            className={inputCls}
          />
        </div>
        <div className={compact ? "sm:col-span-2 flex justify-end gap-2 pt-0.5" : "flex items-end"}>
          {compact && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1.5 rounded-lg border border-border text-xs cursor-pointer"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className={
              compact
                ? "px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                : "w-full rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
            }
          >
            {saving ? "Salvando..." : "Salvar Ajuste"}
          </button>
        </div>
      </div>
    </form>
  );
}
