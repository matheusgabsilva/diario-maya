export interface SeizureRow {
  id: number;
  occurred_at: string;
  duration_bucket: "< 1 min" | "1-2 min" | "2-5 min" | "> 5 min";
  duration_minutes: number | null;
  seizure_type: "generalizada" | "focal" | "atipica";
  signs_json: string;
  triggers_json: string;
  pre_ictal: string;
  post_ictal: string;
  recovery_minutes: number | null;
  rescue_given: number;
  rescue_details: string;
  video_url: string;
  notes: string;
  recorded_by_id: number | null;
  recorded_by_name: string;
  created_at: string;
  updated_at: string;
}

const BRT_OFFSET = "-03:00";
const BRT_OFFSET_MS = -3 * 60 * 60 * 1000;

export function parseClinicalTimestamp(raw: string | null | undefined): number {
  if (!raw) return Number.NaN;
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    return new Date(trimmed).getTime();
  }
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00${BRT_OFFSET}`
    : `${trimmed}${BRT_OFFSET}`;
  return new Date(normalized).getTime();
}

export function toBrtDateTimePrefix(epochMs: number): string {
  return new Date(epochMs + BRT_OFFSET_MS).toISOString().slice(0, 16);
}

export function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function enrichSeizures(rows: SeizureRow[], neighborTimestamps: number[] = []) {
  const timestamps = rows.map((r) => parseClinicalTimestamp(r.occurred_at));
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  return rows.map((row, idx) => {
    const ts = timestamps[idx];
    const hasCluster =
      Number.isFinite(ts) &&
      (timestamps.some((otherTs, otherIdx) => otherIdx !== idx && Number.isFinite(otherTs) && Math.abs(ts - otherTs) <= ONE_DAY_MS) ||
        neighborTimestamps.some((otherTs) => Number.isFinite(otherTs) && Math.abs(ts - otherTs) <= ONE_DAY_MS));
    const isProlonged =
      row.duration_bucket === "> 5 min" || (row.duration_minutes !== null && row.duration_minutes > 5);

    return {
      id: row.id,
      occurred_at: row.occurred_at,
      duration_bucket: row.duration_bucket,
      duration_minutes: row.duration_minutes,
      seizure_type: row.seizure_type,
      signs: parseJsonArray(row.signs_json),
      triggers: parseJsonArray(row.triggers_json),
      pre_ictal: row.pre_ictal,
      post_ictal: row.post_ictal,
      recovery_minutes: row.recovery_minutes,
      rescue_given: row.rescue_given === 1,
      rescue_details: row.rescue_details,
      video_url: row.video_url,
      notes: row.notes,
      recorded_by_id: row.recorded_by_id,
      recorded_by_name: row.recorded_by_name,
      created_at: row.created_at,
      updated_at: row.updated_at,
      alerts: {
        cluster24h: hasCluster,
        prolonged: isProlonged,
      },
    };
  });
}

export function computeDaysWithoutSeizure(latestOccurredAt: string | null, nowMs = Date.now()): number | null {
  if (!latestOccurredAt) return null;
  const ts = parseClinicalTimestamp(latestOccurredAt);
  if (!Number.isFinite(ts)) return null;
  const diffDays = Math.floor((nowMs - ts) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}
