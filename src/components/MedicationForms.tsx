import { useState } from "react";
import { Plus } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
import { toLocalDateInput } from "../lib/format.ts";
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
    ? "rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
    : "rounded-xl border border-border px-3 py-2 text-sm text-ink";

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={compact ? "rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-2.5" : "space-y-3"}
    >
      <div className={compact ? "grid grid-cols-1 sm:grid-cols-2 gap-2" : "grid grid-cols-1 sm:grid-cols-3 gap-3"}>
        <input
          type="text"
          required
          value={newMed.name}
          onChange={(e) => setNewMed({ ...newMed, name: e.target.value })}
          placeholder="Nome (ex.: Fenobarbital)"
          className={inputCls}
        />
        <input
          type="text"
          required
          value={newMed.dosage}
          onChange={(e) => setNewMed({ ...newMed, dosage: e.target.value })}
          placeholder="Dose (ex.: 50 mg)"
          className={inputCls}
        />
        {!compact && (
          <input
            type="date"
            required
            value={newMed.started_at}
            onChange={(e) => setNewMed({ ...newMed, started_at: e.target.value })}
            className={inputCls}
          />
        )}
      </div>

      {compact ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newMed.schedule_text}
              onChange={(e) => setNewMed({ ...newMed, schedule_text: e.target.value })}
              placeholder="Descrição (ex.: 12/12h)"
              className={inputCls}
            />
            <input
              type="date"
              required
              value={newMed.started_at}
              onChange={(e) => setNewMed({ ...newMed, started_at: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newMed.reminder_times_input}
              onChange={(e) => setNewMed({ ...newMed, reminder_times_input: e.target.value })}
              placeholder="Lembretes HH:MM (ex.: 08:00, 20:00)"
              className={inputCls}
            />
            <input
              type="text"
              value={newMed.notes}
              onChange={(e) => setNewMed({ ...newMed, notes: e.target.value })}
              placeholder="Observações (ex.: dar após comer)"
              className={inputCls}
            />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={newMed.schedule_text}
            onChange={(e) => setNewMed({ ...newMed, schedule_text: e.target.value })}
            placeholder="Descrição (ex.: 12/12h)"
            className={inputCls}
          />
          <input
            type="text"
            value={newMed.reminder_times_input}
            onChange={(e) => setNewMed({ ...newMed, reminder_times_input: e.target.value })}
            placeholder="Lembretes (ex.: 08:00, 20:00)"
            className={inputCls}
          />
          <input
            type="text"
            value={newMed.notes}
            onChange={(e) => setNewMed({ ...newMed, notes: e.target.value })}
            placeholder="Observações (ex.: dar após comer)"
            className={inputCls}
          />
        </div>
      )}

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
    ? "rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
    : "rounded-xl border border-border px-3 py-2 text-xs text-ink";

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={
        compact
          ? "pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-2"
          : "pt-2.5 border-t border-border grid grid-cols-1 sm:grid-cols-4 gap-2.5"
      }
    >
      <select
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
      <input
        type="text"
        value={adjustForm.new_dosage}
        onChange={(e) => setAdjustForm({ ...adjustForm, new_dosage: e.target.value })}
        placeholder="Nova dose"
        disabled={adjustForm.change_type === "suspensao"}
        className={`${inputCls} disabled:opacity-50`}
      />
      <input
        type="text"
        value={adjustForm.schedule_text}
        onChange={(e) => setAdjustForm({ ...adjustForm, schedule_text: e.target.value })}
        placeholder="Horários (ex.: 12/12h)"
        disabled={adjustForm.change_type === "suspensao"}
        className={`${inputCls} disabled:opacity-50`}
      />
      <input
        type="date"
        required
        value={adjustForm.changed_at}
        onChange={(e) => setAdjustForm({ ...adjustForm, changed_at: e.target.value })}
        className={inputCls}
      />
      <input
        type="text"
        value={adjustForm.reason}
        onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
        placeholder="Motivo (opcional)"
        className={`${compact ? "sm:col-span-2" : "sm:col-span-3"} ${inputCls}`}
      />
      {compact ? (
        <div className="sm:col-span-2 flex justify-end gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1 rounded-lg border border-border text-xs cursor-pointer"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-3 py-1 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            {saving ? "Salvando..." : "Salvar Ajuste"}
          </button>
        </div>
      ) : (
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-60 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
        >
          {saving ? "Salvando..." : "Salvar Ajuste"}
        </button>
      )}
    </form>
  );
}
