export type UserRole = "admin" | "family";

export interface User {
  id: number;
  name: string;
  role: UserRole;
  active?: number;
  created_at?: string;
}

export interface PetProfile {
  id: number;
  name: string;
  breed: string;
  birth_date: string;
  allergies: string;
  vet_name: string;
  vet_phone: string;
  clinic_24h_name: string;
  clinic_24h_phone: string;
  rescue_protocol: string;
  notes: string;
  updated_at: string;
}

export type DurationBucket = "< 1 min" | "1-2 min" | "2-5 min" | "> 5 min";
export type SeizureType = "generalizada" | "focal" | "atipica";

export interface Seizure {
  id: number;
  occurred_at: string;
  duration_bucket: DurationBucket;
  duration_minutes: number | null;
  seizure_type: SeizureType;
  signs: string[];
  triggers: string[];
  pre_ictal: string;
  post_ictal: string;
  recovery_minutes: number | null;
  rescue_given: boolean;
  rescue_details: string;
  video_url: string;
  notes: string;
  recorded_by_id: number | null;
  recorded_by_name: string;
  created_at: string;
  updated_at: string;
  alerts: {
    cluster24h: boolean;
    prolonged: boolean;
  };
}

export interface Medication {
  id: number;
  name: string;
  dosage: string;
  schedule_text: string;
  reminder_times?: string[];
  notes: string;
  active: number;
  started_at: string;
  ended_at: string | null;
}

export type MedicationChangeType = "inicio" | "aumento" | "reducao" | "troca" | "suspensao" | "ajuste";

export interface MedicationChange {
  id: number;
  medication_id: number;
  medication_name: string;
  change_type: MedicationChangeType;
  previous_dosage: string;
  new_dosage: string;
  reason: string;
  changed_at: string;
  recorded_by_name: string;
}

export interface WeightLog {
  id: number;
  weight_kg: number;
  measured_at: string;
  notes: string;
  recorded_by_id: number | null;
  recorded_by_name: string;
}

export type ExamKind = "consulta" | "exame_sangue" | "dosagem_serica" | "imagem" | "outro";

export interface ExamRecord {
  id: number;
  event_date: string;
  kind: ExamKind;
  title: string;
  vet_notes: string;
  file_url: string;
  recorded_by_id: number | null;
  recorded_by_name: string;
}

export interface DashboardData {
  profile: PetProfile;
  activeMedications: Medication[];
  latestWeight: WeightLog | null;
  daysWithoutSeizure: number | null;
  last30DaysCount: number;
  latestSeizure: Seizure | null;
  recentSeizures: Seizure[];
  hasRecentAlert: boolean;
  recentAlertReasons: {
    prolonged: boolean;
    cluster24h: boolean;
  };
}

export interface PaginationInfo {
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface ReportData {
  generatedAt: string;
  period: { from: string | null; to: string | null };
  profile: PetProfile;
  latestWeight?: WeightLog | null;
  activeMedications: Medication[];
  summary: {
    totalSeizures: number;
    daysWithoutSeizure: number | null;
    avgDurationMin: number | null;
    maxDurationMin: number | null;
    avgIntervalDays: number | null;
    prolongedCount: number;
    clusterCount: number;
    rescueCount: number;
  };
  seizures: Seizure[];
  medicationChanges: MedicationChange[];
  weights: WeightLog[];
  exams: ExamRecord[];
  limits?: {
    seizures: { limit: number; truncated: boolean };
    medicationChanges: { limit: number; truncated: boolean };
    weights: { limit: number; truncated: boolean };
    exams: { limit: number; truncated: boolean };
  };
}

export interface VetShareLink {
  id: number;
  label: string;
  period_from: string;
  period_to: string;
  include_weights: number;
  include_exams: number;
  expires_at: string;
  created_by_name: string;
  created_at: string;
}
