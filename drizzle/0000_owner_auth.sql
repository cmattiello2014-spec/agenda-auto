CREATE TABLE owner_account (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  identity TEXT NOT NULL,
  username TEXT NOT NULL,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  attempt_window INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE owner_session (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
