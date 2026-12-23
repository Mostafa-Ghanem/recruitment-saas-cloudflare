-- Hiring requisitions, reusable job templates, and the job created from a requisition.
CREATE TABLE recruitment_requisitions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time','part_time','contract','internship')),
  headcount INTEGER NOT NULL CHECK (headcount BETWEEN 1 AND 1000),
  budget INTEGER CHECK (budget IS NULL OR budget >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK (currency IN ('EGP','SAR')),
  owner_member_id TEXT REFERENCES workspace_members(id) ON DELETE SET NULL,
  needs_approval INTEGER NOT NULL DEFAULT 1 CHECK (needs_approval IN (0,1)),
  status TEXT NOT NULL CHECK (status IN ('pending','approved','returned')),
  review_note TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX recruitment_requisitions_workspace_created_idx ON recruitment_requisitions(workspace_id,created_at);
--> statement-breakpoint
CREATE INDEX recruitment_requisitions_owner_idx ON recruitment_requisitions(owner_member_id);
--> statement-breakpoint
CREATE TABLE recruitment_job_templates (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time','part_time','contract','internship')),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_job_templates_workspace_name_uidx ON recruitment_job_templates(workspace_id,name);
--> statement-breakpoint
ALTER TABLE recruitment_jobs ADD COLUMN requisition_id TEXT REFERENCES recruitment_requisitions(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_jobs_requisition_uidx ON recruitment_jobs(requisition_id) WHERE requisition_id IS NOT NULL;
