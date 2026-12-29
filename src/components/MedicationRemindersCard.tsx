import { useState } from "react";
import { Bell, BellOff, CalendarPlus, Clock, Pencil, Check, X } from "lucide-react";
import { apiFetch } from "../lib/api.ts";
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
  const [timesInput, setTimesInput] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);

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
    } else if (res === "unsupported") {
      setNotifFeedback("Este navegador não suporta notificações. Use 'Adicionar ao Calendário' para alarmes no celular.");
    } else {
      setNotifFeedback("Permissão bloqueada no navegador. Libere nas configurações ou use 'Adicionar ao Calendário'.");
    }
  }

  function handleDownloadIcs() {
    const ics = buildMedicationIcs(petName, medications);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `lembretes-${petName.toLowerCase().replace(/\s+/g, "-")}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function saveTimes(medId: number) {
    if (savingId !== null) return;
    setSavingId(medId);
    try {
      const reminder_times = parseReminderTimesInput(timesInput);
      await apiFetch(`/api/medications/${medId}/reminders`, {
        method: "PATCH",
        body: JSON.stringify({ reminder_times }),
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
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary" />
            Lembretes de Medicação no Celular
          </h2>
          {nextSlot ? (
            <p className="text-xs text-ink-muted mt-0.5">
              Próxima dose: <strong className="font-mono text-ink">{nextSlot.time}</strong> · {nextSlot.medName} ({nextSlot.dosage})
            </p>
          ) : (
            <p className="text-xs text-ink-muted mt-0.5">
              Configure os horários (HH:MM) abaixo para ativar alertas e adicionar à agenda do celular.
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

          {allSlots.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft hover:bg-primary/15 text-primary text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Adicionar ao Calendário
            </button>
          )}
        </div>
      </div>

      {notifFeedback && (
        <div className="rounded-xl bg-surface-muted/70 px-3 py-2 text-xs text-ink">{notifFeedback}</div>
      )}

      <ul className="divide-y divide-border">
        {medications.map((m) => {
          const times = m.reminder_times ?? [];
          const isEditing = editingMedId === m.id;
          return (
            <li key={m.id} className="py-2.5 first:pt-0 last:pb-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-ink">{m.name}</span>{" "}
                  <span className="text-xs text-ink-muted">({m.dosage})</span>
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
                </div>

                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMedId(m.id);
                      setTimesInput(times.join(", "));
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                    Horários
                  </button>
                )}
              </div>

              {isEditing && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={timesInput}
                    onChange={(e) => setTimesInput(e.target.value)}
                    placeholder="Ex.: 08:00, 20:00"
                    className="flex-1 min-w-44 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-mono text-ink"
                  />
                  <button
                    type="button"
                    disabled={savingId === m.id}
                    onClick={() => void saveTimes(m.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Salvar
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMedId(null)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-border text-xs text-ink-muted cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
