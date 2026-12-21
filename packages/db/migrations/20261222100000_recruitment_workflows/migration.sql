-- A member keeps one recruitment role, now on several jobs. The column order is unchanged.
CREATE TABLE recruitment_access_next (
 member_id TEXT NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 permission TEXT NOT NULL CHECK(permission IN ('recruiter','manager','interviewer')),
 job_id TEXT,
 CHECK ((permission='recruiter')=(job_id IS NULL)),
 FOREIGN KEY(workspace_id,job_id) REFERENCES recruitment_jobs(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO recruitment_access_next SELECT member_id,workspace_id,permission,job_id FROM recruitment_access;
--> statement-breakpoint
DROP TABLE recruitment_access;
--> statement-breakpoint
ALTER TABLE recruitment_access_next RENAME TO recruitment_access;
--> statement-breakpoint
-- One row per member and job, and one row for a recruiter, whose job is null.
CREATE UNIQUE INDEX recruitment_access_member_job_uidx ON recruitment_access(member_id,coalesce(job_id,''));
--> statement-breakpoint
CREATE INDEX recruitment_access_workspace_job_idx ON recruitment_access(workspace_id,job_id);
--> statement-breakpoint
-- Each change of a job's workflow adds a version. Versions are never edited, so an
-- application that points at one keeps its steps.
CREATE TABLE recruitment_workflows (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  template TEXT NOT NULL CHECK (template IN ('quick','standard','high_volume','specialist')),
  steps TEXT NOT NULL CHECK (json_valid(steps)),
  created_at TEXT NOT NULL,
  FOREIGN KEY(workspace_id,job_id) REFERENCES recruitment_jobs(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_workflows_job_version_uidx ON recruitment_workflows(workspace_id,job_id,version);
--> statement-breakpoint
ALTER TABLE recruitment_applications ADD COLUMN workflow_id TEXT REFERENCES recruitment_workflows(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX recruitment_applications_workflow_idx ON recruitment_applications(workflow_id) WHERE workflow_id IS NOT NULL;
--> statement-breakpoint
-- Every way an application is created pins the job's current version.
CREATE TRIGGER recruitment_pin_workflow AFTER INSERT ON recruitment_applications
WHEN NEW.workflow_id IS NULL
BEGIN
 UPDATE recruitment_applications SET workflow_id=(
  SELECT w.id FROM recruitment_workflows w
  WHERE w.workspace_id=NEW.workspace_id AND w.job_id=NEW.job_id ORDER BY w.version DESC LIMIT 1
 ) WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TABLE recruitment_application_steps (
  workspace_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  step_key TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  done_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,application_id,step_key),
  FOREIGN KEY(workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
