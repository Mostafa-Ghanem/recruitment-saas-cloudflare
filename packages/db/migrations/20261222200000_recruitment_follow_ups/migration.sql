-- The next action owed on an application, with its owner, due day and result.
-- "Overdue" is derived from due_on, so a finished task cannot leave an alert behind.
CREATE TABLE recruitment_follow_ups (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  owner_member_id TEXT REFERENCES workspace_members(id) ON DELETE SET NULL,
  next_action TEXT NOT NULL,
  due_on TEXT NOT NULL CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  outcome TEXT CHECK (outcome IN ('done','reached','no_answer','wrong_number')),
  completed_at TEXT,
  completed_by_user_id TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((completed_at IS NULL) = (outcome IS NULL)),
  CONSTRAINT recruitment_follow_ups_workspace_application_fk
    FOREIGN KEY (workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_follow_ups_application_idx ON recruitment_follow_ups(workspace_id,application_id,created_at);
--> statement-breakpoint
CREATE INDEX recruitment_follow_ups_owner_idx ON recruitment_follow_ups(owner_member_id);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_follow_ups_open_uidx ON recruitment_follow_ups(workspace_id,application_id) WHERE completed_at IS NULL;
