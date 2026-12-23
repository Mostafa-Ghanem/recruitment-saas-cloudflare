CREATE TABLE recruitment_messages (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  template TEXT NOT NULL CHECK (template IN ('job_invitation')),
  locale TEXT NOT NULL CHECK (locale IN ('ar','en')),
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed','cancelled','unconfirmed')),
  reason TEXT,
  generation INTEGER NOT NULL DEFAULT 1,
  send_at TEXT NOT NULL,
  sent_at TEXT,
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id, job_id)
    REFERENCES recruitment_jobs(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, candidate_id)
    REFERENCES recruitment_candidates(workspace_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_messages_once_uidx
  ON recruitment_messages(workspace_id, job_id, candidate_id, template);
--> statement-breakpoint
CREATE INDEX recruitment_messages_due_idx ON recruitment_messages(status, send_at);
--> statement-breakpoint
CREATE INDEX recruitment_messages_candidate_idx
  ON recruitment_messages(workspace_id, candidate_id);
