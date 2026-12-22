-- A scheduled interview: one slot for one candidate, or for several of one job.
-- starts_at and ends_at are UTC instants; time_zone is where it was agreed.
-- change_id names the save that wrote the current revision, so the statements
-- batched with that save run only when it won.
CREATE TABLE recruitment_interviews (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  round INTEGER NOT NULL CHECK (round >= 1),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('in_person','phone','video')),
  details TEXT NOT NULL DEFAULT '' CHECK (length(details) <= 2000),
  state TEXT NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled','cancelled')),
  revision INTEGER NOT NULL DEFAULT 1,
  change_id TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (ends_at > starts_at),
  CONSTRAINT recruitment_interviews_workspace_job_fk
    FOREIGN KEY (workspace_id,job_id)
    REFERENCES recruitment_jobs(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_interviews_calendar_idx ON recruitment_interviews(workspace_id,state,starts_at);
--> statement-breakpoint
CREATE INDEX recruitment_interviews_job_idx ON recruitment_interviews(workspace_id,job_id);
--> statement-breakpoint
-- activity_id is the candidate's own "booked" entry in the application history.
CREATE TABLE recruitment_interview_participants (
  interview_id TEXT NOT NULL REFERENCES recruitment_interviews(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  activity_id TEXT NOT NULL REFERENCES recruitment_hiring_activities(id) ON DELETE CASCADE,
  PRIMARY KEY (interview_id,application_id),
  CONSTRAINT recruitment_interview_participants_application_fk
    FOREIGN KEY (workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_interview_participants_application_idx ON recruitment_interview_participants(workspace_id,application_id);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_interview_participants_activity_uidx ON recruitment_interview_participants(activity_id);
--> statement-breakpoint
CREATE TABLE recruitment_interview_interviewers (
  interview_id TEXT NOT NULL REFERENCES recruitment_interviews(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE,
  PRIMARY KEY (interview_id,member_id)
);
--> statement-breakpoint
CREATE INDEX recruitment_interview_interviewers_member_idx ON recruitment_interview_interviewers(member_id);
--> statement-breakpoint
-- An interview entry is history: scheduled_at is the time that event set or
-- cancelled. The current time is only on recruitment_interviews.
ALTER TABLE recruitment_hiring_activities ADD COLUMN interview_id TEXT REFERENCES recruitment_interviews(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE recruitment_hiring_activities ADD COLUMN interview_event TEXT
  CHECK (interview_event IS NULL OR interview_event IN ('booked','rescheduled','cancelled'));
--> statement-breakpoint
-- An evaluation's score for each criterion, with the wording it was scored on.
ALTER TABLE recruitment_hiring_activities ADD COLUMN criteria TEXT
  CHECK (criteria IS NULL OR (kind = 'feedback' AND json_valid(criteria)));
--> statement-breakpoint
CREATE INDEX recruitment_hiring_interview_idx ON recruitment_hiring_activities(interview_id) WHERE interview_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO recruitment_interviews
  (id,workspace_id,job_id,round,starts_at,ends_at,time_zone,mode,details,change_id,created_by_user_id,created_at,updated_at)
SELECT h.id,h.workspace_id,a.job_id,
  row_number() OVER (PARTITION BY h.application_id ORDER BY h.scheduled_at,h.id),
  h.scheduled_at,strftime('%Y-%m-%dT%H:%M:%fZ',h.scheduled_at,'+30 minutes'),
  'UTC','in_person',h.details,h.id,h.actor_user_id,h.created_at,h.created_at
FROM recruitment_hiring_activities h
JOIN recruitment_applications a ON a.workspace_id=h.workspace_id AND a.id=h.application_id
WHERE h.kind='interview' AND h.interview_id IS NULL;
--> statement-breakpoint
INSERT INTO recruitment_interview_participants(interview_id,application_id,workspace_id,activity_id)
SELECT id,application_id,workspace_id,id FROM recruitment_hiring_activities
WHERE kind='interview' AND interview_id IS NULL;
--> statement-breakpoint
UPDATE recruitment_hiring_activities SET interview_id=id,interview_event='booked'
WHERE kind='interview' AND interview_id IS NULL;
--> statement-breakpoint
-- What a job's evaluations are scored on, in order.
CREATE TABLE recruitment_job_criteria (
  workspace_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  labels TEXT NOT NULL CHECK (json_valid(labels)),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id,job_id),
  CONSTRAINT recruitment_job_criteria_workspace_job_fk
    FOREIGN KEY (workspace_id,job_id)
    REFERENCES recruitment_jobs(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
-- A named test and its result, entered by hand.
CREATE TABLE recruitment_test_results (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(name) <= 120),
  score REAL NOT NULL,
  max_score REAL NOT NULL,
  recorded_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (max_score > 0 AND max_score <= 10000 AND score >= 0 AND score <= max_score),
  CONSTRAINT recruitment_test_results_workspace_application_fk
    FOREIGN KEY (workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_test_results_application_idx ON recruitment_test_results(workspace_id,application_id,created_at);
