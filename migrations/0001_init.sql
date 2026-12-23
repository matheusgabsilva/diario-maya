-- Schema inicial do Diário Clínico da Maya

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'family')) DEFAULT 'family',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS pet_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT 'Maya',
  breed TEXT NOT NULL DEFAULT '',
  birth_date TEXT NOT NULL DEFAULT '',
  allergies TEXT NOT NULL DEFAULT '',
  vet_name TEXT NOT NULL DEFAULT '',
  vet_phone TEXT NOT NULL DEFAULT '',
  clinic_24h_name TEXT NOT NULL DEFAULT '',
  clinic_24h_phone TEXT NOT NULL DEFAULT '',
  rescue_protocol TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO pet_profile (id, name) VALUES (1, 'Maya');

CREATE TABLE IF NOT EXISTS weight_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  weight_kg REAL NOT NULL,
  measured_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recorded_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_weight_logs_measured_at ON weight_logs(measured_at DESC);

CREATE TABLE IF NOT EXISTS medications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  dosage TEXT NOT NULL,
  schedule_text TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS medication_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medication_id INTEGER REFERENCES medications(id) ON DELETE CASCADE,
  medication_name TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('inicio', 'aumento', 'reducao', 'troca', 'suspensao', 'ajuste')),
  previous_dosage TEXT NOT NULL DEFAULT '',
  new_dosage TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  changed_at TEXT NOT NULL,
  recorded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recorded_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_medication_changes_changed_at ON medication_changes(changed_at DESC);

CREATE TABLE IF NOT EXISTS seizures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  duration_bucket TEXT NOT NULL CHECK (duration_bucket IN ('< 1 min', '1-2 min', '2-5 min', '> 5 min')),
  duration_minutes REAL,
  seizure_type TEXT NOT NULL CHECK (seizure_type IN ('generalizada', 'focal', 'atipica')),
  signs_json TEXT NOT NULL DEFAULT '[]',
  triggers_json TEXT NOT NULL DEFAULT '[]',
  pre_ictal TEXT NOT NULL DEFAULT '',
  post_ictal TEXT NOT NULL DEFAULT '',
  recovery_minutes INTEGER,
  rescue_given INTEGER NOT NULL DEFAULT 0,
  rescue_details TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  recorded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recorded_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_seizures_occurred_at ON seizures(occurred_at DESC);

CREATE TABLE IF NOT EXISTS exams_appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('consulta', 'exame_sangue', 'dosagem_serica', 'imagem', 'outro')),
  title TEXT NOT NULL,
  vet_notes TEXT NOT NULL DEFAULT '',
  file_url TEXT NOT NULL DEFAULT '',
  recorded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recorded_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_exams_event_date ON exams_appointments(event_date DESC);
