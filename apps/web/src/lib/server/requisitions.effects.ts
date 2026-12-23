/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import { JOB_ROOM, roomArgs } from './recruitment-limits'
import { recruitmentLimits } from './recruitment-plan-limits'
import { PlanLimitError } from '../capability-error'
import { authorizedWorkspace, clean } from './recruitment.effects'
import {
  type JobTemplate,
  type Requisition,
  type RequisitionBoard,
  type RequisitionResult
} from './requisitions'

const EMPLOYMENT_TYPES = new Set(['full_time', 'part_time', 'contract', 'internship'])
const PAGE_SIZE = 20

/** Recruiters and administrators. Only administrators decide a request. */
export async function loadRequisitionsHandler(input: {
  workspaceSlug: string
  page: number
}): Promise<RequisitionBoard> {
  const { workspaceId, role, db } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const offset =
    Number.isSafeInteger(input.page) && input.page >= 0 && input.page < 1_000_000
      ? input.page * PAGE_SIZE
      : 0
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [requests, members, templates] = await Promise.all([
    db
      .prepare(`SELECT r.id,r.title,r.department,r.branch,r.employment_type,r.headcount,
        r.budget,r.currency,r.owner_member_id,u.name AS owner_name,r.needs_approval,
        r.status,r.review_note,r.revision,j.id AS job_id
        FROM recruitment_requisitions r
        LEFT JOIN workspace_members m ON m.id=r.owner_member_id AND m.workspaceId=r.workspace_id
        LEFT JOIN user u ON u.id=m.userId
        LEFT JOIN recruitment_jobs j ON j.requisition_id=r.id AND j.workspace_id=r.workspace_id
        WHERE r.workspace_id=?
        ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?`)
      .bind(workspaceId, PAGE_SIZE + 1, offset)
      .all<Requisition>(),
    db
      .prepare(`SELECT m.id,u.name FROM workspace_members m
        JOIN user u ON u.id=m.userId WHERE m.workspaceId=? ORDER BY u.name,m.id LIMIT 200`)
      .bind(workspaceId)
      .all<{ id: string; name: string }>(),
    db
      .prepare(`SELECT id,name,title,department,location,employment_type,description
        FROM recruitment_job_templates WHERE workspace_id=? ORDER BY name LIMIT 100`)
      .bind(workspaceId)
      .all<JobTemplate>()
  ])
  return {
    rows: requests.results.slice(0, PAGE_SIZE),
    more: requests.results.length > PAGE_SIZE,
    canDecide: role !== 'member',
    members: members.results,
    templates: templates.results
  }
}

export async function saveRequisitionHandler(input: {
  workspaceSlug: string
  requisitionId?: string | undefined
  revision?: number | undefined
  title: string
  department: string
  branch: string
  employmentType: string
  headcount: number
  budget: number | null
  currency: string
  ownerMemberId: string | null
  needsApproval: boolean
}): Promise<RequisitionResult> {
  const { workspaceId, role, db } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  // Otherwise a recruiter could approve their own request by switching approval off.
  if (!input.needsApproval && role === 'member') {
    throw new Error('Validation: only an administrator can skip approval')
  }
  const title = clean(input.title, 150)
  const department = clean(input.department, 100)
  const branch = clean(input.branch, 100)
  if (title.length < 3 || !EMPLOYMENT_TYPES.has(input.employmentType)) {
    throw new Error('Validation: title or employment type is invalid')
  }
  if (
    !Number.isSafeInteger(input.headcount) ||
    input.headcount < 1 ||
    input.headcount > 1000
  ) {
    throw new Error('Validation: headcount must be between 1 and 1000')
  }
  if (
    input.budget !== null &&
    (!Number.isSafeInteger(input.budget) || input.budget < 0)
  ) {
    throw new Error('Validation: budget must be a whole number')
  }
  if (input.currency !== 'EGP' && input.currency !== 'SAR') {
    throw new Error('Validation: unsupported currency')
  }
  if (input.ownerMemberId) {
    const owner = await db
      .prepare('SELECT id FROM workspace_members WHERE id=? AND workspaceId=?')
      .bind(input.ownerMemberId, workspaceId)
      .first()
    if (!owner) {
      throw new Error('Validation: the owner is not a member of this company')
    }
  }
  const now = new Date().toISOString()
  const status = input.needsApproval ? 'pending' : 'approved'
  const fields = [
    title,
    department,
    branch,
    input.employmentType,
    input.headcount,
    input.budget,
    input.currency,
    input.ownerMemberId || null,
    input.needsApproval ? 1 : 0,
    status
  ]
  if (!input.requisitionId) {
    await db
      .prepare(`INSERT INTO recruitment_requisitions
        (title,department,branch,employment_type,headcount,budget,currency,owner_member_id,
        needs_approval,status,id,workspace_id,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(...fields, crypto.randomUUID(), workspaceId, now, now)
      .run()
    return { ok: true }
  }
  // An approved request that needed approval is frozen: editing it would keep
  // an approval for figures nobody approved. A request with a job is history.
  const update = await db
    .prepare(`UPDATE recruitment_requisitions SET title=?,department=?,branch=?,
      employment_type=?,headcount=?,budget=?,currency=?,owner_member_id=?,needs_approval=?,
      status=?,review_note='',revision=revision+1,updated_at=?
      WHERE workspace_id=? AND id=? AND revision=?
      AND (status<>'approved' OR needs_approval=0)
      AND NOT EXISTS (SELECT 1 FROM recruitment_jobs j WHERE j.requisition_id=recruitment_requisitions.id)`)
    .bind(...fields, now, workspaceId, input.requisitionId, input.revision ?? 0)
    .run()
  return update.meta.changes === 0 ? { ok: false, reason: 'stale' } : { ok: true }
}

export async function decideRequisitionHandler(input: {
  workspaceSlug: string
  requisitionId: string
  revision: number
  decision: 'approved' | 'returned'
  note: string
}): Promise<RequisitionResult> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug)
  const note = clean(input.note, 500)
  if (input.decision === 'returned' && !note) {
    throw new Error('Validation: say what needs to change')
  }
  const update = await db
    .prepare(`UPDATE recruitment_requisitions
      SET status=?,review_note=?,revision=revision+1,updated_at=?
      WHERE workspace_id=? AND id=? AND revision=? AND status='pending'`)
    .bind(
      input.decision,
      input.decision === 'returned' ? note : '',
      new Date().toISOString(),
      workspaceId,
      input.requisitionId,
      input.revision
    )
    .run()
  return update.meta.changes === 0 ? { ok: false, reason: 'stale' } : { ok: true }
}

/** One draft job per approved request; a repeat returns the job already made. */
export async function createJobFromRequisitionHandler(input: {
  workspaceSlug: string
  requisitionId: string
  templateId?: string | undefined
}): Promise<{ id: string }> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  // One statement, so the approval check and the insert cannot be split by a
  // concurrent edit, and the unique index settles two simultaneous creators.
  const { planId, openJobs } = await recruitmentLimits(workspaceId)
  await db
    .prepare(`INSERT OR IGNORE INTO recruitment_jobs
      (id,workspace_id,title,department,location,employment_type,description,status,
      requisition_id,created_at,updated_at)
      SELECT ?,r.workspace_id,r.title,r.department,r.branch,r.employment_type,
      COALESCE((SELECT t.description FROM recruitment_job_templates t
        WHERE t.id=? AND t.workspace_id=r.workspace_id),''),'draft',r.id,?,?
      FROM recruitment_requisitions r
      WHERE r.workspace_id=? AND r.id=? AND r.status='approved' AND ${JOB_ROOM}`)
    .bind(
      id,
      input.templateId ?? '',
      now,
      now,
      workspaceId,
      input.requisitionId,
      ...roomArgs(openJobs, workspaceId)
    )
    .run()
  const job = await db
    .prepare(
      'SELECT id FROM recruitment_jobs WHERE workspace_id=? AND requisition_id=?'
    )
    .bind(workspaceId, input.requisitionId)
    .first<{ id: string }>()
  if (!job) {
    const approved = await db
      .prepare(
        "SELECT 1 FROM recruitment_requisitions WHERE workspace_id=? AND id=? AND status='approved'"
      )
      .bind(workspaceId, input.requisitionId)
      .first()
    if (approved) {
      throw new PlanLimitError(planId, openJobs ?? 0)
    }
    throw new Error('Validation: the request is not approved')
  }
  return job
}

export async function saveJobTemplateHandler(input: {
  workspaceSlug: string
  jobId: string
  name: string
}): Promise<RequisitionResult> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const name = clean(input.name, 100)
  if (name.length < 2) {
    throw new Error('Validation: name the template')
  }
  const job = await db
    .prepare('SELECT id FROM recruitment_jobs WHERE workspace_id=? AND id=?')
    .bind(workspaceId, input.jobId)
    .first()
  if (!job) {
    throw new Error('Job not found in this workspace')
  }
  const insert = await db
    .prepare(`INSERT OR IGNORE INTO recruitment_job_templates
      (id,workspace_id,name,title,department,location,employment_type,description,created_at)
      SELECT ?,workspace_id,?,title,department,location,employment_type,description,?
      FROM recruitment_jobs WHERE workspace_id=? AND id=?`)
    .bind(crypto.randomUUID(), name, new Date().toISOString(), workspaceId, input.jobId)
    .run()
  return insert.meta.changes === 0
    ? { ok: false, reason: 'duplicate-name' }
    : { ok: true }
}

export async function deleteJobTemplateHandler(input: {
  workspaceSlug: string
  templateId: string
}): Promise<void> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  await db
    .prepare('DELETE FROM recruitment_job_templates WHERE workspace_id=? AND id=?')
    .bind(workspaceId, input.templateId)
    .run()
}
