DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE error_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_key TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  cause TEXT NOT NULL DEFAULT '',
  fix_steps TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'warning',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE occurrences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  error_code_id INTEGER,
  raw_code TEXT NOT NULL,
  station TEXT NOT NULL DEFAULT '',
  unit_sn TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  occurred_at INTEGER NOT NULL
);
