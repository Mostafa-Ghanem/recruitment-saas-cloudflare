-- Keep approved personnel records independent of recruitment retention.
CREATE TABLE hr_employees (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  start_date TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  documents INTEGER NOT NULL DEFAULT 0 CHECK(documents IN (0,1)),
  access INTEGER NOT NULL DEFAULT 0 CHECK(access IN (0,1)),
  orientation INTEGER NOT NULL DEFAULT 0 CHECK(orientation IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX hr_employees_application_uidx ON hr_employees(workspace_id,application_id);
--> statement-breakpoint
CREATE UNIQUE INDEX hr_employees_candidate_uidx ON hr_employees(workspace_id,candidate_id);
--> statement-breakpoint
CREATE INDEX hr_employees_start_idx ON hr_employees(workspace_id,start_date,id);
