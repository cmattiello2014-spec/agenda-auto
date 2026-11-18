CREATE TABLE business_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  saved_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE business_backup (
  day TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  state_json TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER business_daily_backup BEFORE UPDATE ON business_state
BEGIN
  INSERT OR IGNORE INTO business_backup (day, revision, state_json)
    VALUES (date('now', '-3 hours'), OLD.revision, OLD.state_json);
  DELETE FROM business_backup WHERE day NOT IN (
    SELECT day FROM business_backup ORDER BY day DESC LIMIT 30
  );
END;
--> statement-breakpoint
CREATE TABLE vehicle_photo (
  id TEXT PRIMARY KEY,
  image BLOB NOT NULL
);
