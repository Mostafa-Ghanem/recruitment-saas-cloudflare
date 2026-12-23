CREATE TABLE recruitment_cvs (
  workspace_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 2097152),
  created_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,application_id),
  FOREIGN KEY(workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE RESTRICT
);
