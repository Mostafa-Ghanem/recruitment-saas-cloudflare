/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { type RecruitmentApplication } from './recruitment'
import { type BoardColumn } from './recruitment-board'
import { STAGES, authorizedWorkspace, clean } from './recruitment.effects'

const COLUMN_PAGE = 20

/**
 * One stage column with its own page. The search matches the list view's,
 * and the total counts every matching row, not only the page.
 */
export async function loadRecruitmentBoardColumnHandler(input: {
  workspaceSlug: string
  stage: string
  search: string
  page: number
}): Promise<BoardColumn> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  if (!STAGES.has(input.stage)) {
    throw new Error('Validation: unsupported recruitment stage')
  }
  if (!Number.isSafeInteger(input.page) || input.page < 0 || input.page > 1_000_000) {
    throw new Error('Invalid page')
  }
  const search = clean(input.search, 150)
  const from = `FROM recruitment_applications a
    JOIN recruitment_candidates c ON c.id=a.candidate_id AND c.workspace_id=a.workspace_id
    JOIN recruitment_jobs j ON j.id=a.job_id AND j.workspace_id=a.workspace_id
    WHERE a.workspace_id=? AND a.stage=?
    AND instr(lower(c.full_name || ' ' || c.phone || ' ' || c.email || ' ' || j.title),lower(?))>0`
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [rows, total] = await Promise.all([
    db
      .prepare(`SELECT a.id,a.candidate_id,c.full_name,c.email,c.phone,
        a.job_id,j.title AS job_title,a.stage,a.created_at,
        (SELECT avg(h.score) FROM recruitment_hiring_activities h
          WHERE h.workspace_id=a.workspace_id AND h.application_id=a.id AND h.kind='feedback') AS average_score,
        (SELECT count(h.score) FROM recruitment_hiring_activities h
          WHERE h.workspace_id=a.workspace_id AND h.application_id=a.id AND h.kind='feedback') AS score_count
        ${from}
        ORDER BY a.updated_at DESC,a.id DESC LIMIT ? OFFSET ?`)
      .bind(workspaceId, input.stage, search, COLUMN_PAGE + 1, input.page * COLUMN_PAGE)
      .all<RecruitmentApplication>(),
    db
      .prepare(`SELECT count(*) AS n ${from}`)
      .bind(workspaceId, input.stage, search)
      .first<{ n: number }>()
  ])
  return {
    stage: input.stage,
    rows: rows.results.slice(0, COLUMN_PAGE),
    more: rows.results.length > COLUMN_PAGE,
    total: total?.n ?? 0
  }
}
