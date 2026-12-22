-- What a recruiter reported after calling or messaging a candidate. Opening a
-- phone or WhatsApp link writes nothing here, and no message text is kept.
CREATE TABLE recruitment_contact_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('phone','whatsapp')),
  outcome TEXT NOT NULL CHECK (outcome IN ('reached','no_answer','wrong_number','call_later')),
  call_back_on TEXT CHECK (call_back_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at TEXT NOT NULL,
  CHECK ((outcome = 'call_later') = (call_back_on IS NOT NULL)),
  CONSTRAINT recruitment_contact_attempts_workspace_application_fk
    FOREIGN KEY (workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_contact_attempts_application_idx ON recruitment_contact_attempts(workspace_id,application_id,created_at);
