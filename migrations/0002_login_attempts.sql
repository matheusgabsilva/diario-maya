-- Proteção contra brute-force de PIN por usuário e IP

CREATE TABLE IF NOT EXISTS login_attempts (
  user_id INTEGER NOT NULL,
  client_ip TEXT NOT NULL,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, client_ip)
);
