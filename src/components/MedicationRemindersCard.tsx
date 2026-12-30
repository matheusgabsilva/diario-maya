import { useState } from "react";
import { Bell, BellOff, CalendarPlus, Clock, Pencil, Check, X, Plus } from "lucide-react";
import { HelpPanel, HelpToggleButton, useHelpToggle } from "./HelpTip.tsx";
import { apiFetch } from "../lib/api.ts";
import { MEDICATION_REMINDER_PRESETS } from "../lib/format.ts";
import {
  buildMedicationIcs,
  isNotificationsEnabled,
  parseReminderTimesInput,
  requestNotificationPermission,
  setNotificationsEnabled,
  showMedicationNotification,
} from "../lib/reminders.ts";
import type { Medication } from "../types.ts";

interface MedicationRemindersCardProps {
  petName: string;
  medications: Medication[];
  onUpdated: () => void;
}

export function MedicationRemindersCard({ petName, medications, onUpdated }: MedicationRemindersCardProps) {
  const [notifActive, setNotifActive] = useState(() => isNotificationsEnabled());
  const [notifFeedback, setNotifFeedback] = useState("");
  const [editingMedId, setEditingMedId] = useState<number | null>(null);
  const [editingTimes, setEditingTimes] = useState<string[]>([]);
  const [pickerTime, setPickerTime] = useState("08:00");
  const [savingId, setSavingId] = useState<number | null>(null);
  const remindersHelp = useHelpToggle();

  const now = new Date();
  const currentHm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  const allSlots = medications
    .flatMap((m) =>
      (m.reminder_times ?? []).map((time) => ({
        medId: m.id,
        medName: m.name,
        dosage: m.dosage,
        time,
      }))
    )
    .sort((a, b) => a.time.localeCompare(b.time));

  const nextSlot = allSlots.find((s) => s.time >= currentHm) ?? allSlots[0] ?? null;

  async function handleToggleNotifications() {
    setNotifFeedback("");
    if (notifActive) {
      setNotificationsEnabled(false);
      setNotifActive(false);
      setNotifFeedback("Notificações no navegador pausadas.");
      return;
    }

    const res = await requestNotificationPermission();
    if (res === "granted") {
      setNotifActive(true);
      setNotifFeedback("Notificações ativadas neste aparelho!");
      await showMedicationNotification(
        `Lembretes da ${petName}`,
        "Notificações ativadas para horários de medicação."
      );
    } else if (res === "dismissed") {
      setNotifFeedback("Aviso fechado sem escolher. Toque novamente em 'Ativar notificações' e selecione Permitir.");
    } else if (res === "unsupported") {
      setNotifFeedback("Este navegador não suporta notificações. Configure os horários abaixo e toque em 'Adicionar ao Calendário' para criar alarmes no celular.");
    } else {
      setNotifFeedback(
        "Notificações bloqueadas neste aparelho. Para liberar: no Android, segure o ícone do app/navegador → Informações do app → Notificações → Permitir (ou toque no cadeado do endereço do site). Se preferir alarmes mesmo com o app fechado, configure os horários abaixo e toque em 'Adicionar ao Calendário'."
      );
    }
  }

  function handleDownloadIcs() {
    if (allSlots.length === 0) {
      setNotifFeedback(
        "Configure primeiro pelo menos um horário tocando em 'Horários' em um medicamento abaixo — depois toque em 'Adicionar ao Calendário'."
      );
      return;
    }
    setNotifFeedback("");
    const ics = buildMedicationIcs(petName, medications);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lembretes-${petName.toLowerCase().replace(/\s+/g, "-")}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function addTimeSlot(raw: string) {
    const parsed = parseReminderTimesInput(raw);
    if (parsed.length === 0) return;
    setEditingTimes((prev) => Array.from(new Set([...prev, ...parsed])).sort().slice(0, 8));
  }

  function removeTimeSlot(slot: string) {
    setEditingTimes((prev) => prev.filter((item) => item !== slot));
  }

  async function saveTimes(medId: number) {
    if (savingId !== null) return;
    setSavingId(medId);
    try {
      await apiFetch(`/api/medications/${medId}/reminders`, {
        method: "PATCH",
        body: JSON.stringify({ reminder_times: editingTimes }),
      });
      setEditingMedId(null);
      onUpdated();
    } catch {
      setNotifFeedback("Não foi possível salvar os horários.");
    } finally {
      setSavingId(null);
    }
  }

  if (medications.length === 0) return null;

  return (
    <section className="bg-surface border border-border rounded-2xl p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" />
              Lembretes de Medicação no Celular
            </h2>
            <HelpToggleButton
              open={remindersHelp.open}
              onToggle={remindersHelp.toggle}
              controlsId={remindersHelp.id}
              label="Como funcionam os lembretes e o calendário?"
            />
          </div>
          {nextSlot ? (
            <p className="text-xs text-ink-muted mt-0.5">
              Próxima dose: <strong className="font-mono text-ink">{nextSlot.time}</strong> · {nextSlot.medName} ({nextSlot.dosage})
            </p>
          ) : (
            <p className="text-xs text-ink-muted mt-0.5">
              Toque em <strong>Horários</strong> abaixo para escolher os horários das doses.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleNotifications()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
              notifActive
                ? "border-success/30 bg-success-soft text-success"
                : "border-border bg-surface hover:bg-surface-muted text-ink"
            }`}
          >
            {notifActive ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            {notifActive ? "Notificações ativas" : "Ativar notificações"}
          </button>

          <button
            type="button"
            onClick={handleDownloadIcs}
            className={`inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold px-2.5 py-1.5 cursor-pointer transition-colors ${
              allSlots.length > 0
                ? "border-primary/30 bg-primary-soft hover:bg-primary/15 text-primary"
                : "border-border bg-surface-muted/60 text-ink-muted hover:text-ink"
            }`}
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Adicionar ao Calendário
          </button>
        </div>
      </div>

      {remindersHelp.open && (
        <HelpPanel id={remindersHelp.id}>
          <p>
            <strong>Ativar notificações:</strong> mostra um alerta no navegador enquanto o site/app estiver aberto neste aparelho.
          </p>
          <p>
            <strong>Adicionar ao Calendário:</strong> gera um arquivo <code>.ics</code> que cria alarmes diários na agenda do celular (Google Agenda ou Apple Calendário) — toca 5 minutos antes mesmo com o app fechado.
          </p>
        </HelpPanel>
      )}

      {notifFeedback && (
        <div className="rounded-xl bg-surface-muted/70 px-3 py-2 text-xs text-ink">{notifFeedback}</div>
      )}

      <ul className="divide-y divide-border">
        {medications.map((m) => {
          const times = m.reminder_times ?? [];
          const isEditing = editingMedId === m.id;
          return (
            <li key={m.id} className="py-2.5 first:pt-0 last:pb-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-ink">{m.name}</span>{" "}
                  <span className="text-xs text-ink-muted">({m.dosage})</span>
                  {!isEditing && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {times.length > 0 ? (
                        times.map((t) => (
                          <span
                            key={t}
                            className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-primary-soft text-primary"
                          >
                            {t}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-ink-muted">Sem horários configurados</span>
                      )}
                    </div>
                  )}
                </div>

                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMedId(m.id);
                      setEditingTimes([...times].sort());
                      setPickerTime("08:00");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                    Horários
                  </button>
                )}
              </div>

              {isEditing && (
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3 space-y-2.5">
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-ink-muted">Atalhos rápidos:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {MEDICATION_REMINDER_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setEditingTimes([...preset.times])}
                          className="px-2 py-1 rounded-lg border border-border bg-surface hover:bg-surface-muted text-[11px] font-medium text-ink cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="time"
                      aria-label="Escolher horário do lembrete"
                      value={pickerTime}
                      onChange={(e) => setPickerTime(e.target.value)}
                      className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-mono text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => addTimeSlot(pickerTime)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-primary/40 bg-primary-soft text-primary text-xs font-semibold hover:bg-primary/15 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar horário
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {editingTimes.length === 0 ? (
                      <span className="text-xs text-ink-muted">Nenhum horário selecionado (lembrete desativado)</span>
                    ) : (
                      editingTimes.map((slot) => (
                        <span
                          key={slot}
                          className="inline-flex items-center gap-1 font-mono text-xs font-semibold pl-2.5 pr-1.5 py-1 rounded-lg bg-primary-soft text-primary border border-primary/25"
                        >
                          {slot}
                          <button
                            type="button"
                            onClick={() => removeTimeSlot(slot)}
                            aria-label={`Remover horário ${slot}`}
                            className="p-0.5 rounded hover:bg-primary/15 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingMedId(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink-muted cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingId === m.id}
                      onClick={() => void saveTimes(m.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {savingId === m.id ? "Salvando..." : "Salvar horários"}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
