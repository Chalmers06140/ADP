ALTER TABLE submissions ADD COLUMN public_visible INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE custom_terminals (
  case_id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  latitude REAL,
  longitude REAL
);
