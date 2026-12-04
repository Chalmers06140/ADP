CREATE TABLE submissions (
  case_id TEXT PRIMARY KEY NOT NULL,
  edit_token TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE seminar_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
