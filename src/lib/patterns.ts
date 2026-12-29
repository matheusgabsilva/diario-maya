import type { MedicationChange, Seizure } from "../types.ts";

export interface MonthlyChartBucket {
  key: string;
  label: string;
  count: number;
  prolonged: number;
  changes: MedicationChange[];
}

export interface SeizurePatterns {
  topTriggers: Array<{ name: string; count: number }>;
  timeOfDay: Array<{ label: string; range: string; count: number; pct: number }>;
}

export function buildMonthlyChart(
  seizures: Seizure[],
  medicationChanges: MedicationChange[]
): MonthlyChartBucket[] {
  const buckets = new Map<string, MonthlyChartBucket>();

  const ensureBucket = (d: Date) => {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      const label = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit" }).format(d);
      bucket = { key, label, count: 0, prolonged: 0, changes: [] };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  const asc = [...seizures].sort(
    (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
  );

  for (const s of asc) {
    const d = new Date(s.occurred_at);
    if (Number.isNaN(d.getTime())) continue;
    const bucket = ensureBucket(d);
    bucket.count += 1;
    if (s.alerts.prolonged) bucket.prolonged += 1;
  }

  for (const ch of medicationChanges) {
    const d = new Date(`${ch.changed_at.slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.changes.push(ch);
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function computeSeizurePatterns(seizures: Seizure[]): SeizurePatterns {
  const triggerCounts = new Map<string, number>();
  const periods = [
    { label: "Madrugada", range: "00h–06h", count: 0 },
    { label: "Manhã", range: "06h–12h", count: 0 },
    { label: "Tarde", range: "12h–18h", count: 0 },
    { label: "Noite", range: "18h–00h", count: 0 },
  ];

  for (const s of seizures) {
    for (const trig of s.triggers) {
      const clean = trig.trim();
      if (!clean) continue;
      triggerCounts.set(clean, (triggerCounts.get(clean) ?? 0) + 1);
    }

    const d = new Date(s.occurred_at);
    if (!Number.isNaN(d.getTime())) {
      const hour = d.getHours();
      if (hour < 6) periods[0].count += 1;
      else if (hour < 12) periods[1].count += 1;
      else if (hour < 18) periods[2].count += 1;
      else periods[3].count += 1;
    }
  }

  const topTriggers = Array.from(triggerCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 3);

  const total = seizures.length || 1;
  const timeOfDay = periods.map((p) => ({
    ...p,
    pct: seizures.length > 0 ? Math.round((p.count / total) * 100) : 0,
  }));

  return { topTriggers, timeOfDay };
}
