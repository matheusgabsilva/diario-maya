-- Índice composto para consultas de medicações ativas ordenadas por data de início
CREATE INDEX IF NOT EXISTS idx_medications_active_started
  ON medications(active, started_at DESC, id DESC);
