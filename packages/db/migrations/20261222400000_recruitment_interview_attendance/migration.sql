-- Whether the candidate came to an interview. An interview with no row here is
-- "not recorded": older interviews are neither backfilled nor guessed.
CREATE TABLE recruitment_interview_attendance (
  activity_id TEXT PRIMARY KEY NOT NULL
    REFERENCES recruitment_hiring_activities(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  attended INTEGER NOT NULL CHECK (attended IN (0,1)),
  recorded_by_user_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
