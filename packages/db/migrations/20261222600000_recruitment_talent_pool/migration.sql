CREATE TABLE recruitment_talent_pool (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL,
  added_by_user_id TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,candidate_id),
  FOREIGN KEY(workspace_id,candidate_id) REFERENCES recruitment_candidates(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE recruitment_job_invitations (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  invited_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,job_id,candidate_id),
  FOREIGN KEY(workspace_id,job_id) REFERENCES recruitment_jobs(workspace_id,id) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id,candidate_id) REFERENCES recruitment_candidates(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_job_invitations_candidate_idx ON recruitment_job_invitations(workspace_id,candidate_id);
--> statement-breakpoint
CREATE TABLE recruitment_saved_filters (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  list TEXT NOT NULL CHECK (list IN ('applications','pool')),
  search TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT '',
  job_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(workspace_id,user_id,name)
);
