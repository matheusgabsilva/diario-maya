-- Links temporários somente leitura para compartilhamento com veterinário
CREATE TABLE IF NOT EXISTS vet_share_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT '',
  period_from TEXT NOT NULL DEFAULT '',
  period_to TEXT NOT NULL DEFAULT '',
  include_weights INTEGER NOT NULL DEFAULT 1,
  include_exams INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_vet_share_links_expires ON vet_share_links(expires_at);

-- Horários estruturados (HH:MM) para lembretes e notificações de medicações
ALTER TABLE medications ADD COLUMN reminder_times_json TEXT NOT NULL DEFAULT '[]';
