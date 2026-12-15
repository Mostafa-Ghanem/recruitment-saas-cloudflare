-- (workspace_id, job_id) is the exact leftmost prefix of the non-partial
-- recruitment_applications_workspace_job_candidate_uidx, which already serves
-- every job-scoped lookup and the job foreign-key cascade as a covering search
-- (EXPLAIN QUERY PLAN in docs/recruitment/CLOUDFLARE_COST_AR.md). Dropping it
-- saves one D1 row written per application insert or delete.
-- Revert: CREATE INDEX recruitment_applications_workspace_job_idx ON recruitment_applications(workspace_id,job_id);
DROP INDEX IF EXISTS recruitment_applications_workspace_job_idx;
