CREATE TABLE recruitment_privacy_settings (
  workspace_id TEXT PRIMARY KEY NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  terms_version TEXT,
  terms_accepted_at TEXT,
  terms_accepted_by_user_id TEXT,
  unsuccessful_months INTEGER CHECK (unsuccessful_months BETWEEN 1 AND 120),
  pool_months INTEGER CHECK (pool_months BETWEEN 1 AND 120),
  response_days INTEGER CHECK (response_days BETWEEN 1 AND 365),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE recruitment_consents (
  workspace_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  policy_url TEXT NOT NULL,
  consented_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, application_id),
  FOREIGN KEY (workspace_id, application_id)
    REFERENCES recruitment_applications(workspace_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
-- No free text: a closed request must not keep anything about the person.
CREATE TABLE recruitment_data_requests (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('access','deletion')),
  candidate_id TEXT NOT NULL,
  received_on TEXT NOT NULL,
  due_on TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed','declined')),
  decline_reason TEXT CHECK (decline_reason IN ('unverified','withdrawn','hired','erased')),
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_by_user_id TEXT,
  closed_at TEXT
);
--> statement-breakpoint
CREATE INDEX recruitment_data_requests_workspace_created_idx
  ON recruitment_data_requests(workspace_id, created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_data_requests_open_uidx
  ON recruitment_data_requests(workspace_id, candidate_id, kind) WHERE status = 'open';
