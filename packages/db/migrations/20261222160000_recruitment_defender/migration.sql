ALTER TABLE recruitment_cvs ADD COLUMN scan_state TEXT NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN scan_digest TEXT;
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN scan_lease TEXT;
--> statement-breakpoint
ALTER TABLE recruitment_cvs ADD COLUMN scan_after INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
-- Existing uploads were admitted only after a synchronous clean verdict.
UPDATE recruitment_cvs SET scan_state='external' WHERE object_key NOT LIKE '/%';
--> statement-breakpoint
CREATE INDEX recruitment_cv_queue ON recruitment_cvs(workspace_id,scan_state,scan_after,created_at);
