-- Quarantine: a CV stays unavailable until the scanner returns a clean verdict
-- for this exact object (scan_id + sha256). Existing rows start unavailable.
ALTER TABLE recruitment_cvs ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
  CHECK(status IN ('pending','clean','rejected'));
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN sha256 TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN scan_id TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN submitted_at TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN scanned_at TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_cvs_scan_id_uq ON recruitment_cvs(scan_id) WHERE scan_id<>'';
