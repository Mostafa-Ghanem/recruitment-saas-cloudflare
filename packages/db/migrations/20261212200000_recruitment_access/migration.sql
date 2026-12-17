CREATE TABLE recruitment_access (
 member_id TEXT PRIMARY KEY NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 permission TEXT NOT NULL CHECK(permission IN ('recruiter','manager','interviewer')),
 job_id TEXT,
 CHECK ((permission='recruiter')=(job_id IS NULL)),
 FOREIGN KEY(workspace_id,job_id) REFERENCES recruitment_jobs(workspace_id,id) ON DELETE CASCADE
);
