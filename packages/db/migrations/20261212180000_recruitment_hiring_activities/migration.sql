-- Append-only application history. A handoff is an internal pending HR request.
CREATE TABLE recruitment_hiring_activities (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('note','interview','feedback','offer','handoff')),
  details TEXT NOT NULL CHECK (length(details) <= 2000 AND (kind='handoff' OR length(trim(details)) > 0)),
  scheduled_at TEXT,
  score INTEGER,
  offer_status TEXT,
  created_at TEXT NOT NULL,
  CHECK ((kind='interview') = (scheduled_at IS NOT NULL)),
  CHECK ((kind='feedback') = (score IS NOT NULL)),
  CHECK (score IS NULL OR (typeof(score)='integer' AND score BETWEEN 1 AND 5)),
  CHECK ((kind='offer') = (offer_status IS NOT NULL)),
  CHECK (offer_status IS NULL OR offer_status IN ('draft','sent','accepted','declined')),
  CONSTRAINT recruitment_hiring_workspace_application_fk
    FOREIGN KEY(workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_hiring_timeline_idx
  ON recruitment_hiring_activities(workspace_id,application_id,created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_hiring_handoff_uidx
  ON recruitment_hiring_activities(workspace_id,application_id) WHERE kind='handoff';
