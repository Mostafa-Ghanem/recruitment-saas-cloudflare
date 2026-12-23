/* oxlint-disable effect/noThrowStatement, effect/noNewError, effect/noTryCatch, no-await-in-loop, react-doctor/async-await-in-loop -- validation follows recruitment.effects.ts; a bulk action handles one record at a time so each has its own result. */
import {
  type BulkAction,
  type BulkRecord,
  type ExportInput,
  type ListInput,
  type PreviewInput,
  type RemoveFilterInput,
  type RunInput,
  type SavedFilter,
  type SaveFilterInput,
  type TalentData,
  type TalentFilter,
  type TalentRow
} from './talent'
import { type MoveApplicationInput } from './recruitment'
import {
  authorizedWorkspace,
  clean,
  moveRecruitmentApplicationHandler
} from './recruitment.effects'
import { csvDocument } from '../csv-export'
import { auditStatement } from './audit-statement'

/** Records listed, and so the most one bulk action can touch. */
const BULK_LIMIT = 50
const EXPORT_LIMIT = 5000

/** Only recruiters and administrators see contact details, so only they get in. */
async function talentScope(slug: string) {
  return authorizedWorkspace(slug, 'recruit')
}

/** Every branch is scoped to the workspace, whatever ids the client sent. */
function listStatement(
  db: D1Database,
  workspaceId: string,
  filter: TalentFilter,
  ids: ReadonlyArray<string>,
  limit: number
) {
  const search = clean(filter.search, 150)
  const picked = JSON.stringify(ids)
  if (filter.list === 'applications') {
    return db
      .prepare(`SELECT a.id,a.candidate_id,c.full_name,c.email,c.phone,
        j.title AS job_title,a.stage,a.utm_source AS source,a.created_at AS date,
        EXISTS (SELECT 1 FROM recruitment_talent_pool p WHERE p.workspace_id=a.workspace_id
          AND p.candidate_id=a.candidate_id) AS in_pool,NULL AS invited_to
        FROM recruitment_applications a
        JOIN recruitment_candidates c ON c.id=a.candidate_id AND c.workspace_id=a.workspace_id
        JOIN recruitment_jobs j ON j.id=a.job_id AND j.workspace_id=a.workspace_id
        WHERE a.workspace_id=?1 AND (?2='' OR a.stage=?2) AND (?3='' OR a.job_id=?3)
        AND instr(lower(c.full_name || ' ' || c.phone || ' ' || c.email || ' ' || j.title),lower(?4))>0
        AND (?5='[]' OR a.id IN (SELECT value FROM json_each(?5)))
        ORDER BY a.created_at DESC,a.id DESC LIMIT ?6`)
      .bind(workspaceId, filter.stage, filter.jobId, search, picked, limit)
  }
  // A pool candidate is shown with their latest application.
  return db
    .prepare(`SELECT c.id,c.id AS candidate_id,c.full_name,c.email,c.phone,
      COALESCE(j.title,'') AS job_title,COALESCE(a.stage,'') AS stage,
      COALESCE(a.utm_source,'') AS source,p.added_at AS date,1 AS in_pool,
      (SELECT group_concat(v.title, ', ') FROM recruitment_job_invitations i
        JOIN recruitment_jobs v ON v.id=i.job_id AND v.workspace_id=i.workspace_id
        WHERE i.workspace_id=p.workspace_id AND i.candidate_id=p.candidate_id) AS invited_to
      FROM recruitment_talent_pool p
      JOIN recruitment_candidates c ON c.id=p.candidate_id AND c.workspace_id=p.workspace_id
      LEFT JOIN recruitment_applications a ON a.id=(SELECT l.id FROM recruitment_applications l
        WHERE l.workspace_id=p.workspace_id AND l.candidate_id=p.candidate_id
        ORDER BY l.created_at DESC,l.id DESC LIMIT 1)
      LEFT JOIN recruitment_jobs j ON j.id=a.job_id AND j.workspace_id=a.workspace_id
      WHERE p.workspace_id=?1
      AND (?2='' OR EXISTS (SELECT 1 FROM recruitment_applications f
        WHERE f.workspace_id=p.workspace_id AND f.candidate_id=p.candidate_id AND f.job_id=?2))
      AND instr(lower(c.full_name || ' ' || c.phone || ' ' || c.email),lower(?3))>0
      AND (?4='[]' OR p.candidate_id IN (SELECT value FROM json_each(?4)))
      ORDER BY p.added_at DESC,c.id DESC LIMIT ?5`)
    .bind(workspaceId, filter.jobId, search, picked, limit)
}

type ListRow = TalentRow & { source: string; date: string }

export async function load(input: ListInput): Promise<TalentData> {
  const { db, workspaceId, actorUserId } = await talentScope(input.workspaceSlug)
  // oxlint-disable-next-line effect/noNewPromise -- independent D1 reads; Promise.all is the Cloudflare API boundary
  const [rows, jobs, saved] = await Promise.all([
    listStatement(db, workspaceId, input, [], BULK_LIMIT + 1).all<ListRow>(),
    db
      .prepare(`SELECT id,title,status FROM recruitment_jobs WHERE workspace_id=?
        ORDER BY created_at DESC,id DESC LIMIT 200`)
      .bind(workspaceId)
      .all<TalentData['jobs'][number]>(),
    db
      .prepare(`SELECT id,name,list,search,stage,job_id AS jobId FROM recruitment_saved_filters
        WHERE workspace_id=? AND user_id=? ORDER BY name LIMIT 30`)
      .bind(workspaceId, actorUserId)
      .all<SavedFilter>()
  ])
  return {
    rows: rows.results.slice(0, BULK_LIMIT),
    more: rows.results.length > BULK_LIMIT,
    jobs: jobs.results,
    saved: saved.results
  }
}

function checkedIds(ids: ReadonlyArray<string>): Array<string> {
  const unique = [...new Set(ids)]
  if (unique.length === 0 || unique.length > BULK_LIMIT) {
    throw new Error('Validation: choose between 1 and 50 records')
  }
  return unique
}

function checkedAction(action: BulkAction) {
  if (
    action.kind === 'move' &&
    action.stage === 'rejected' &&
    (!action.reason || (action.reason === 'other' && !action.note.trim()))
  ) {
    throw new Error('Validation: write the rejection reason')
  }
}

/** What the action would do to one record now; writes nothing. */
async function inspect(
  db: D1Database,
  workspaceId: string,
  action: BulkAction,
  id: string
): Promise<BulkRecord> {
  if (action.kind === 'move') {
    const row = await db
      .prepare(`SELECT a.stage,c.full_name AS name FROM recruitment_applications a
        JOIN recruitment_candidates c ON c.id=a.candidate_id AND c.workspace_id=a.workspace_id
        WHERE a.workspace_id=? AND a.id=?`)
      .bind(workspaceId, id)
      .first<{ stage: string; name: string }>()
    if (!row) {
      return { id, name: '', expected: '', status: 'failed', reason: 'unavailable' }
    }
    const record = { id, name: row.name, expected: row.stage }
    return row.stage === action.stage
      ? { ...record, status: 'unchanged', reason: 'stage' }
      : { ...record, status: 'ready' }
  }
  const jobId = action.kind === 'invite' ? action.jobId : ''
  const row = await db
    .prepare(`SELECT c.full_name AS name,c.email,c.phone,
      (SELECT status FROM recruitment_jobs WHERE workspace_id=c.workspace_id AND id=?1) AS job,
      EXISTS (SELECT 1 FROM recruitment_talent_pool p WHERE p.workspace_id=c.workspace_id
        AND p.candidate_id=c.id) AS pooled,
      EXISTS (SELECT 1 FROM recruitment_applications a WHERE a.workspace_id=c.workspace_id
        AND a.candidate_id=c.id AND a.job_id=?1) AS applied,
      EXISTS (SELECT 1 FROM recruitment_job_invitations i WHERE i.workspace_id=c.workspace_id
        AND i.candidate_id=c.id AND i.job_id=?1) AS invited
      FROM recruitment_candidates c WHERE c.workspace_id=?2 AND c.id=?3`)
    .bind(jobId, workspaceId, id)
    .first<{
      name: string
      email: string
      phone: string
      job: string | null
      pooled: number
      applied: number
      invited: number
    }>()
  if (!row) {
    return { id, name: '', expected: '', status: 'failed', reason: 'unavailable' }
  }
  const record = { id, name: row.name, expected: '' }
  if (action.kind === 'pool') {
    return row.pooled
      ? { ...record, status: 'unchanged', reason: 'pooled' }
      : { ...record, status: 'ready' }
  }
  if (action.kind === 'unpool') {
    return row.pooled
      ? { ...record, status: 'ready' }
      : { ...record, status: 'unchanged', reason: 'absent' }
  }
  if (row.applied) {
    return { ...record, status: 'unchanged', reason: 'applied' }
  }
  if (row.invited) {
    return { ...record, status: 'unchanged', reason: 'invited' }
  }
  if (row.job !== 'published') {
    return { ...record, status: 'failed', reason: 'closed' }
  }
  return !row.email && !row.phone
    ? { ...record, status: 'failed', reason: 'no_contact' }
    : { ...record, status: 'ready' }
}

export async function preview(input: PreviewInput): Promise<Array<BulkRecord>> {
  const { db, workspaceId } = await talentScope(input.workspaceSlug)
  checkedAction(input.action)
  const records: Array<BulkRecord> = []
  for (const id of checkedIds(input.ids)) {
    records.push(await inspect(db, workspaceId, input.action, id))
  }
  return records
}

/** Every record is checked again here; the preview is not trusted. */
export async function run(input: RunInput): Promise<Array<BulkRecord>> {
  const { db, workspaceId, actorUserId } = await talentScope(input.workspaceSlug)
  const { action } = input
  checkedAction(action)
  checkedIds(input.items.map((item) => item.id))
  const expected = new Map(input.items.map((item) => [item.id, item.expected]))
  const records: Array<BulkRecord> = []
  for (const [id, stage] of expected) {
    const found = await inspect(db, workspaceId, action, id)
    if (found.status !== 'ready') {
      records.push(found)
      continue
    }
    const record = { id, name: found.name, expected: found.expected }
    try {
      if (action.kind === 'move') {
        // The single move: same permission check, expected stage, history and cleanup.
        const move: MoveApplicationInput = {
          workspaceSlug: input.workspaceSlug,
          applicationId: id,
          stage: action.stage,
          expectedStage: stage
        }
        const moved = await moveRecruitmentApplicationHandler(
          action.stage === 'rejected' && action.reason
            ? {
                ...move,
                action: { kind: 'reject', reason: action.reason, note: action.note }
              }
            : move
        )
        records.push(
          moved.ok
            ? { ...record, status: 'done' }
            : { ...record, status: 'failed', reason: 'conflict' }
        )
        continue
      }
      const now = new Date().toISOString()
      if (action.kind === 'unpool') {
        await db
          .prepare(
            `DELETE FROM recruitment_talent_pool WHERE workspace_id=? AND candidate_id=?`
          )
          .bind(workspaceId, id)
          .run()
      } else if (action.kind === 'pool') {
        await db
          .prepare(`INSERT INTO recruitment_talent_pool
            (workspace_id,candidate_id,added_by_user_id,added_at)
            SELECT workspace_id,id,?,? FROM recruitment_candidates
            WHERE workspace_id=? AND id=? ON CONFLICT DO NOTHING`)
          .bind(actorUserId, now, workspaceId, id)
          .run()
      } else {
        // Recorded only. No email or message leaves the application.
        const written = await db
          .prepare(`INSERT INTO recruitment_job_invitations
            (workspace_id,job_id,candidate_id,invited_by_user_id,created_at)
            SELECT c.workspace_id,j.id,c.id,?,? FROM recruitment_candidates c
            JOIN recruitment_jobs j ON j.workspace_id=c.workspace_id AND j.id=?
              AND j.status='published'
            WHERE c.workspace_id=? AND c.id=? ON CONFLICT DO NOTHING`)
          .bind(actorUserId, now, action.jobId, workspaceId, id)
          .run()
        if (!written.meta.changes) {
          records.push(await inspect(db, workspaceId, action, id))
          continue
        }
      }
      records.push({ ...record, status: 'done' })
    } catch {
      records.push({ ...record, status: 'failed', reason: 'error' })
    }
  }
  return records
}

export async function saveFilter(input: SaveFilterInput): Promise<void> {
  const { db, workspaceId, actorUserId } = await talentScope(input.workspaceSlug)
  const name = clean(input.name, 80)
  if (!name) {
    throw new Error('Validation: name the filter')
  }
  await db
    .prepare(`INSERT INTO recruitment_saved_filters
      (id,workspace_id,user_id,name,list,search,stage,job_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(workspace_id,user_id,name) DO UPDATE SET list=excluded.list,
        search=excluded.search,stage=excluded.stage,job_id=excluded.job_id`)
    .bind(
      crypto.randomUUID(),
      workspaceId,
      actorUserId,
      name,
      input.list,
      clean(input.search, 150),
      clean(input.stage, 40),
      clean(input.jobId, 100),
      new Date().toISOString()
    )
    .run()
}

export async function removeFilter(input: RemoveFilterInput): Promise<void> {
  const { db, workspaceId, actorUserId } = await talentScope(input.workspaceSlug)
  await db
    .prepare(
      `DELETE FROM recruitment_saved_filters WHERE workspace_id=? AND user_id=? AND id=?`
    )
    .bind(workspaceId, actorUserId, input.id)
    .run()
}

const HEADINGS = {
  ar: ['الاسم', 'البريد الإلكتروني', 'الهاتف', 'الوظيفة', 'المرحلة', 'المصدر', 'التاريخ'],
  en: ['Name', 'Email', 'Phone', 'Job', 'Stage', 'Source', 'Date']
}

/** Contacts and pipeline position only: no CVs, notes, scores or file keys. */
export async function exportCsv(
  input: ExportInput
): Promise<{ csv: string; count: number }> {
  if (input.ids.length > BULK_LIMIT) {
    throw new Error('Validation: choose between 1 and 50 records')
  }
  const { db, workspaceId, actorUserId } = await talentScope(input.workspaceSlug)
  const { results } = await listStatement(
    db,
    workspaceId,
    input,
    input.ids,
    EXPORT_LIMIT + 1
  ).all<ListRow>()
  if (results.length > EXPORT_LIMIT) {
    throw new Error('Validation: narrow the filter before exporting')
  }
  // Recorded before the file leaves: no audit entry, no export.
  await auditStatement(db, {
    workspaceId,
    actorUserId,
    type: 'recruitment.candidates_exported',
    targetType: 'workspace',
    targetId: workspaceId,
    metadata: { records: results.length, list: input.list }
  }).run()
  return {
    count: results.length,
    csv: csvDocument([
      HEADINGS[input.lang],
      ...results.map((row) => [
        row.full_name,
        row.email,
        row.phone,
        row.job_title,
        row.stage,
        row.source,
        row.date.slice(0, 10)
      ])
    ])
  }
}
