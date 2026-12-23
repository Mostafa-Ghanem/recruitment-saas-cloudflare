/**
 * The plan ceiling as a predicate inside the writing statement, so concurrent
 * requests cannot spend the same slot. Server only. A null limit is unlimited.
 */
export const JOB_ROOM = `(? IS NULL OR (SELECT count(*) FROM recruitment_jobs
  WHERE workspace_id=? AND status<>'closed')<?)`

export const CANDIDATE_ROOM = `(? IS NULL OR (SELECT count(*) FROM recruitment_candidates
  WHERE workspace_id=?)<?)`

/** The parameters of either predicate, in order. */
export function roomArgs(limit: number | null, workspaceId: string) {
  return [limit, workspaceId, limit] as const
}
