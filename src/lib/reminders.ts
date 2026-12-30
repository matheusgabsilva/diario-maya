import type { Medication } from "../types.ts";

const NOTIF_ENABLED_KEY = "maya_med_notifications_enabled";
const NOTIF_FIRED_KEY = "maya_med_notifications_fired";

export function parseReminderTimesInput(raw: string): string[] {
  const matches = raw.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g) ?? [];
  const normalized = matches.map((t) => {
    const [h, m] = t.split(":");
    return `${h.padStart(2, "0")}:${m}`;
  });
  return Array.from(new Set(normalized)).sort().slice(0, 8);
}

export function isNotificationsEnabled(): boolean {
  try {
    return (
      typeof Notification !== "undefined" &&
      Notification.permission === "granted" &&
      window.localStorage.getItem(NOTIF_ENABLED_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function setNotificationsEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(NOTIF_ENABLED_KEY, "1");
    } else {
      window.localStorage.removeItem(NOTIF_ENABLED_KEY);
    }
  } catch {
    // Ignora
  }
}

export async function requestNotificationPermission(): Promise<
  "granted" | "denied" | "dismissed" | "unsupported"
> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "granted") {
    setNotificationsEnabled(true);
    return "granted";
  }
  if (Notification.permission === "denied") {
    setNotificationsEnabled(false);
    return "denied";
  }
  try {
    const result = await Notification.requestPermission();
    if (result === "granted") {
      setNotificationsEnabled(true);
      return "granted";
    }
    setNotificationsEnabled(false);
    return result === "default" ? "dismissed" : "denied";
  } catch {
    setNotificationsEnabled(false);
    return "unsupported";
  }
}

export async function showMedicationNotification(title: string, body: string): Promise<boolean> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          tag: `maya-med-${title}`,
        });
        return true;
      }
    }
    new Notification(title, { body, icon: "/icon-192.png" });
    return true;
  } catch {
    return false;
  }
}

export function wasReminderFiredToday(medId: number, time: string, todayYmd: string): boolean {
  try {
    const raw = window.localStorage.getItem(NOTIF_FIRED_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[`${medId}:${time}`] === todayYmd;
  } catch {
    return false;
  }
}

export function markReminderFiredToday(medId: number, time: string, todayYmd: string): void {
  try {
    const raw = window.localStorage.getItem(NOTIF_FIRED_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    // Limpa chaves de dias anteriores para não crescer
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(map)) {
      if (v === todayYmd) cleaned[k] = v;
    }
    cleaned[`${medId}:${time}`] = todayYmd;
    window.localStorage.setItem(NOTIF_FIRED_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignora
  }
}

export function buildMedicationIcs(petName: string, medications: Medication[]): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Diario da Maya//Lembretes de Medicacao//PT-BR",
    "CALSCALE:GREGORIAN",
  ];

  for (const med of medications) {
    if (med.active !== 1 || !med.reminder_times || med.reminder_times.length === 0) continue;
    for (const time of med.reminder_times) {
      const [hh, mm] = time.split(":");
      if (!hh || !mm) continue;
      lines.push(
        "BEGIN:VEVENT",
        `UID:maya-med-${med.id}-${hh}${mm}@diariomaya`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${y}${m}${d}T${hh}${mm}00`,
        "RRULE:FREQ=DAILY",
        `SUMMARY:Medicação ${petName}: ${med.name} (${med.dosage})`,
        `DESCRIPTION:${med.schedule_text ? `${med.schedule_text}. ` : ""}${med.notes || "Horário programado no Diário da Maya."}`,
        "BEGIN:VALARM",
        "TRIGGER:-PT5M",
        "ACTION:DISPLAY",
        `DESCRIPTION:Em 5 min: ${med.name} (${med.dosage})`,
        "END:VALARM",
        "END:VEVENT"
      );
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
