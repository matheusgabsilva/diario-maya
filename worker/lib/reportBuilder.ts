import {
  computeDaysWithoutSeizure,
  enrichSeizures,
  parseClinicalTimestamp,
  parseJsonArray,
  type SeizureRow,
} from "./clinicalMath.ts";

const REPORT_SEIZURES_LIMIT = 500;
const REPORT_CHANGES_LIMIT = 200;
const REPORT_WEIGHTS_LIMIT = 100;
const REPORT_EXAMS_LIMIT = 100;

export interface MedicationRow {
  id: number;
  name: string;
  dosage: string;
  schedule_text: string;
  reminder_times_json?: string;
  notes: string;
  active: number;
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export function mapMedicationRow(row: MedicationRow) {
  return {
    id: row.id,
    name: row.name,
    dosage: row.dosage,
    schedule_text: row.schedule_text,
    reminder_times: parseJsonArray(row.reminder_times_json ?? "[]"),
    notes: row.notes,
    active: row.active,
    started_at: row.started_at,
    ended_at: row.ended_at,
  };
}

export async function buildReportData(db: D1Database, fromRaw = "", toRaw = "") {
  const from = fromRaw.trim();
  const to = toRaw.trim();
  const toBound = to && to.length === 10 ? `${to}T23:59:59` : to;

  const seizureClauses: string[] = [];
  const seizureParams: unknown[] = [];
  if (from) {
    seizureClauses.push("occurred_at >= ?");
    seizureParams.push(from);
  }
  if (toBound) {
    seizureClauses.push("occurred_at <= ?");
    seizureParams.push(toBound);
  }
  const seizureWhere = seizureClauses.length ? `WHERE ${seizureClauses.join(" AND ")}` : "";

  const fromDate = from ? from.slice(0, 10) : "";
  const toDate = to ? to.slice(0, 10) : "";

  const changeClauses: string[] = [];
  const changeParams: unknown[] = [];
  if (fromDate) {
    changeClauses.push("changed_at >= ?");
    changeParams.push(fromDate);
  }
  if (toDate) {
    changeClauses.push("changed_at <= ?");
    changeParams.push(toDate);
  }
  const changeWhere = changeClauses.length ? `WHERE ${changeClauses.join(" AND ")}` : "";

  const weightClauses: string[] = [];
  const weightParams: unknown[] = [];
  if (fromDate) {
    weightClauses.push("measured_at >= ?");
    weightParams.push(fromDate);
  }
  if (toDate) {
    weightClauses.push("measured_at <= ?");
    weightParams.push(toDate);
  }
  const weightWhere = weightClauses.length ? `WHERE ${weightClauses.join(" AND ")}` : "";

  const examClauses: string[] = [];
  const examParams: unknown[] = [];
  if (fromDate) {
    examClauses.push("event_date >= ?");
    examParams.push(fromDate);
  }
  if (toDate) {
    examClauses.push("event_date <= ?");
    examParams.push(toDate);
  }
  const examWhere = examClauses.length ? `WHERE ${examClauses.join(" AND ")}` : "";

  const [profile, activeMeds, latestWeight, seizuresRes, changesRes, weightsRes, examsRes, latestSeizureRow] =
    await Promise.all([
      db.prepare("SELECT * FROM pet_profile WHERE id = 1").first(),
      db.prepare("SELECT * FROM medications WHERE active = 1 ORDER BY started_at DESC").all<MedicationRow>(),
      db.prepare("SELECT * FROM weight_logs ORDER BY measured_at DESC, id DESC LIMIT 1").first(),
      db.prepare(`SELECT * FROM seizures ${seizureWhere} ORDER BY occurred_at DESC, id DESC LIMIT ?`)
        .bind(...seizureParams, REPORT_SEIZURES_LIMIT + 1)
        .all<SeizureRow>(),
      db.prepare(`SELECT * FROM medication_changes ${changeWhere} ORDER BY changed_at DESC, id DESC LIMIT ?`)
        .bind(...changeParams, REPORT_CHANGES_LIMIT + 1)
        .all(),
      db.prepare(`SELECT * FROM weight_logs ${weightWhere} ORDER BY measured_at DESC, id DESC LIMIT ?`)
        .bind(...weightParams, REPORT_WEIGHTS_LIMIT + 1)
        .all(),
      db.prepare(`SELECT * FROM exams_appointments ${examWhere} ORDER BY event_date DESC, id DESC LIMIT ?`)
        .bind(...examParams, REPORT_EXAMS_LIMIT + 1)
        .all(),
      db.prepare("SELECT occurred_at FROM seizures ORDER BY occurred_at DESC LIMIT 1").first<{
        occurred_at: string;
      }>(),
    ]);

  const seizuresTruncated = seizuresRes.results.length > REPORT_SEIZURES_LIMIT;
  const changesTruncated = changesRes.results.length > REPORT_CHANGES_LIMIT;
  const weightsTruncated = weightsRes.results.length > REPORT_WEIGHTS_LIMIT;
  const examsTruncated = examsRes.results.length > REPORT_EXAMS_LIMIT;

  const reportNeighbor = seizuresTruncated
    ? [parseClinicalTimestamp(seizuresRes.results[REPORT_SEIZURES_LIMIT].occurred_at)]
    : [];
  const seizures = enrichSeizures(
    seizuresTruncated ? seizuresRes.results.slice(0, REPORT_SEIZURES_LIMIT) : seizuresRes.results,
    reportNeighbor
  );
  const medicationChanges = changesTruncated
    ? changesRes.results.slice(0, REPORT_CHANGES_LIMIT)
    : changesRes.results;
  const weights = weightsTruncated ? weightsRes.results.slice(0, REPORT_WEIGHTS_LIMIT) : weightsRes.results;
  const exams = examsTruncated ? examsRes.results.slice(0, REPORT_EXAMS_LIMIT) : examsRes.results;

  const approxMinutesMap: Record<string, number> = {
    "< 1 min": 0.75,
    "1-2 min": 1.5,
    "2-5 min": 3.5,
    "> 5 min": 6,
  };
  const durations = seizures.map((s) => s.duration_minutes ?? approxMinutesMap[s.duration_bucket] ?? 1);
  const avgDurationMin = durations.length
    ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1))
    : null;
  const maxDurationMin = durations.length ? Math.max(...durations) : null;

  let avgIntervalDays: number | null = null;
  if (seizures.length >= 2) {
    const asc = [...seizures].sort(
      (a, b) => parseClinicalTimestamp(a.occurred_at) - parseClinicalTimestamp(b.occurred_at)
    );
    const intervals: number[] = [];
    for (let i = 1; i < asc.length; i++) {
      const diff =
        (parseClinicalTimestamp(asc[i].occurred_at) - parseClinicalTimestamp(asc[i - 1].occurred_at)) /
        (1000 * 60 * 60 * 24);
      intervals.push(Math.max(0, diff));
    }
    avgIntervalDays = Number((intervals.reduce((a, b) => a + b, 0) / intervals.length).toFixed(1));
  }

  return {
    generatedAt: new Date().toISOString(),
    period: { from: from || null, to: to || null },
    profile,
    latestWeight,
    activeMedications: activeMeds.results.map(mapMedicationRow),
    summary: {
      totalSeizures: seizures.length,
      daysWithoutSeizure: computeDaysWithoutSeizure(latestSeizureRow?.occurred_at ?? null),
      avgDurationMin,
      maxDurationMin,
      avgIntervalDays,
      prolongedCount: seizures.filter((s) => s.alerts.prolonged).length,
      clusterCount: seizures.filter((s) => s.alerts.cluster24h).length,
      rescueCount: seizures.filter((s) => s.rescue_given).length,
    },
    seizures,
    medicationChanges,
    weights,
    exams,
    limits: {
      seizures: { limit: REPORT_SEIZURES_LIMIT, truncated: seizuresTruncated },
      medicationChanges: { limit: REPORT_CHANGES_LIMIT, truncated: changesTruncated },
      weights: { limit: REPORT_WEIGHTS_LIMIT, truncated: weightsTruncated },
      exams: { limit: REPORT_EXAMS_LIMIT, truncated: examsTruncated },
    },
  };
}
