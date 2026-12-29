-- Controle de idempotência para importação em lote de receitas médicas.

CREATE TABLE IF NOT EXISTS medication_import_batches (
  batch_id TEXT PRIMARY KEY,
  medication_count INTEGER NOT NULL,
  recorded_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
