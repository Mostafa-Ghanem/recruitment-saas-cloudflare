/* oxlint-disable effect/noThrowStatement, effect/noNewError, effect/noTryCatch, no-await-in-loop, react-doctor/async-await-in-loop -- server-function boundary as in talent.effects.ts; people are deleted one at a time so each has its own result. */
import { erasureKinds, type ErasureKind } from '../erasure-kinds'
import { env } from 'cloudflare:workers'
import { PROCESSING_TERMS_VERSION } from '../privacy-versions'
import { auditStatement } from './audit-statement'
import {
  type DataRequest,
  type DeclineInput,
  type EraseInput,
  type Erasure,
  type ErasureResult,
  type Expired,
  type OpenInput,
  type ExpiredPreview,
  type Person,
  type PrivacyData,
  type PrivacySettings,
  type RequestInput,
  type RetentionInput,
  type RetentionPreview,
  type RetentionResult,
  type RunRetentionInput,
  type SearchInput,
  type VerifiedInput
} from './privacy'
import { authorizedWorkspace, clean } from './recruitment.effects'

/** People listed, and so the most one retention run can delete. */
const BATCH = 50

/** Every function here is for administrators of this company only. */
async function scope(slug: string) {
  return authorizedWorkspace(slug, 'admin')
}
type Scope = Awaited<ReturnType<typeof scope>>

async function readSettings(
  db: D1Database,
  workspaceId: string
): Promise<PrivacySettings> {
  const row = await db
    .prepare('SELECT * FROM recruitment_privacy_settings WHERE workspace_id=?')
    .bind(workspaceId)
    .first<{
      terms_version: string | null
      terms_accepted_at: string | null
      unsuccessful_months: number | null
      pool_months: number | null
      response_days: number | null
      revision: number
    }>()
  const accepted = row?.terms_version === PROCESSING_TERMS_VERSION
  return {
    termsAccepted: accepted,
    termsAcceptedAt: accepted ? row.terms_accepted_at : null,
    unsuccessfulMonths: row?.unsuccessful_months ?? null,
    poolMonths: row?.pool_months ?? null,
    responseDays: row?.response_days ?? null,
    revision: row?.revision ?? 0
  }
}

export async function load(slug: string): Promise<PrivacyData> {
  const { db, workspaceId } = await scope(slug)
  const settings = await readSettings(db, workspaceId)
  const requests = await db
    .prepare(`SELECT r.id,r.kind,r.candidate_id AS candidateId,c.full_name AS name,
      r.received_on AS receivedOn,r.due_on AS dueOn,r.status
      FROM recruitment_data_requests r
      LEFT JOIN recruitment_candidates c
        ON c.id=r.candidate_id AND c.workspace_id=r.workspace_id
      WHERE r.workspace_id=? ORDER BY r.status='open' DESC,r.created_at DESC LIMIT 100`)
    .bind(workspaceId)
    .all<DataRequest>()
  return { settings, requests: requests.results }
}

export async function acceptTerms(slug: string): Promise<void> {
  const { db, workspaceId, actorUserId } = await scope(slug)
  const settings = await readSettings(db, workspaceId)
  if (settings.termsAccepted) {
    return
  }
  const now = new Date().toISOString()
  await db.batch([
    db
      .prepare(`INSERT INTO recruitment_privacy_settings
        (workspace_id,terms_version,terms_accepted_at,terms_accepted_by_user_id,updated_at)
        VALUES(?,?,?,?,?) ON CONFLICT(workspace_id) DO UPDATE SET
        terms_version=excluded.terms_version,terms_accepted_at=excluded.terms_accepted_at,
        terms_accepted_by_user_id=excluded.terms_accepted_by_user_id,
        updated_at=excluded.updated_at`)
      .bind(workspaceId, PROCESSING_TERMS_VERSION, now, actorUserId, now),
    auditStatement(db, {
      workspaceId,
      actorUserId,
      type: 'recruitment.terms_accepted',
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { version: PROCESSING_TERMS_VERSION }
    })
  ])
  await purgeCareers(db, workspaceId, slug)
}

async function purgeCareers(db: D1Database, workspaceId: string, slug: string) {
  const { purgePublicCareers } = await import('./public-careers-cache')
  await purgePublicCareers(db, workspaceId, slug)
}

function period(value: number | null, max: number): number | null {
  if (value !== null && (value < 1 || value > max)) {
    throw new Error('Validation: period is out of range')
  }
  return value
}

/** `false`: someone else saved first; nothing was written. */
export async function saveRetention(input: RetentionInput): Promise<boolean> {
  const { db, workspaceId, actorUserId } = await scope(input.workspaceSlug)
  const months = period(input.unsuccessfulMonths, 120)
  const pool = period(input.poolMonths, 120)
  const days = period(input.responseDays, 365)
  const current = await readSettings(db, workspaceId)
  const retentionChanged =
    months !== current.unsuccessfulMonths || pool !== current.poolMonths
  if (retentionChanged && (months !== null || pool !== null) && !input.confirmed) {
    throw new Error('Validation: confirm the retention periods')
  }
  if (input.revision !== current.revision) {
    return false
  }
  const now = new Date().toISOString()
  const revision = current.revision + 1
  const [written] = await db.batch([
    db
      .prepare(`INSERT INTO recruitment_privacy_settings
        (workspace_id,unsuccessful_months,pool_months,response_days,revision,updated_at)
        VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(workspace_id) DO UPDATE SET
        unsuccessful_months=?2,pool_months=?3,response_days=?4,revision=?5,updated_at=?6
        WHERE revision=?7`)
      .bind(workspaceId, months, pool, days, revision, now, current.revision),
    auditStatement(
      db,
      {
        workspaceId,
        actorUserId,
        type: 'recruitment.retention_changed',
        targetType: 'workspace',
        targetId: workspaceId,
        metadata: {
          unsuccessfulMonths: months ?? 0,
          poolMonths: pool ?? 0,
          responseDays: days ?? 0
        }
      },
      { sql: 'changes()=1', params: [] }
    )
  ])
  await purgeCareers(db, workspaceId, input.workspaceSlug)
  return written?.meta.changes !== 0
}

/** Also true of a hire that has not reached the employee file yet. */
const HIRED = `(EXISTS (SELECT 1 FROM hr_employees WHERE workspace_id=?1 AND candidate_id=?2)
  OR EXISTS (SELECT 1 FROM recruitment_applications
    WHERE workspace_id=?1 AND candidate_id=?2 AND stage='hired'))`

const APPS = `(SELECT id FROM recruitment_applications WHERE workspace_id=?1 AND candidate_id=?2)`

/** Saved searches that spell out this person: search text is stored as typed. */
const FILTERS = `workspace_id=?1 AND length(search)>=3 AND EXISTS (
  SELECT 1 FROM recruitment_candidates c WHERE c.workspace_id=?1 AND c.id=?2 AND (
    instr(lower(c.full_name),lower(search))>0 OR instr(lower(search),lower(c.full_name))>0
    OR (c.email<>'' AND (instr(c.email,lower(search))>0 OR instr(lower(search),c.email)>0))
    OR (c.phone<>'' AND (instr(c.phone,search)>0 OR instr(search,c.phone)>0))))`

function inApps(table: string) {
  return `SELECT COUNT(*) FROM ${table} WHERE workspace_id=?1 AND application_id IN ${APPS}`
}

const counting: Record<ErasureKind, string> = {
  applications: `SELECT COUNT(*) FROM ${APPS}`,
  history: inApps('recruitment_stage_history'),
  activities: inApps('recruitment_hiring_activities'),
  contacts: inApps('recruitment_contact_attempts'),
  followUps: inApps('recruitment_follow_ups'),
  tests: inApps('recruitment_test_results'),
  offers: inApps('recruitment_offers'),
  cvs: inApps('recruitment_cvs'),
  consents: inApps('recruitment_consents'),
  pool: 'SELECT COUNT(*) FROM recruitment_talent_pool WHERE workspace_id=?1 AND candidate_id=?2',
  invitations:
    'SELECT COUNT(*) FROM recruitment_job_invitations WHERE workspace_id=?1 AND candidate_id=?2',
  filters: `SELECT COUNT(*) FROM recruitment_saved_filters WHERE ${FILTERS}`,
  messages:
    'SELECT COUNT(*) FROM recruitment_messages WHERE workspace_id=?1 AND candidate_id=?2'
}

async function inventory(
  db: D1Database,
  workspaceId: string,
  candidateId: string
): Promise<Erasure | null> {
  const columns = erasureKinds.map((kind) => `(${counting[kind]}) AS ${kind}`).join(',')
  const row = await db
    .prepare(`SELECT c.full_name AS name,${HIRED} AS blocked,
      (SELECT group_concat(id || stage || updated_at) FROM recruitment_applications
        WHERE workspace_id=?1 AND candidate_id=?2) AS state,${columns}
      FROM recruitment_candidates c WHERE c.workspace_id=?1 AND c.id=?2`)
    .bind(workspaceId, candidateId)
    .first<
      Record<ErasureKind, number> & {
        name: string
        blocked: number
        state: string | null
      }
    >()
  if (!row) {
    return null
  }
  const counts: Record<ErasureKind, number> = {
    applications: row.applications,
    history: row.history,
    activities: row.activities,
    contacts: row.contacts,
    followUps: row.followUps,
    tests: row.tests,
    offers: row.offers,
    cvs: row.cvs,
    consents: row.consents,
    pool: row.pool,
    invitations: row.invitations,
    filters: row.filters,
    messages: row.messages
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([row.state, counts]))
  )
  return {
    name: row.name,
    counts,
    blocked: row.blocked === 1,
    token: [...new Uint8Array(digest)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  }
}

/**
 * Removes one person from this company. The private files go first: if one
 * cannot be removed, no record is touched and the deletion is not done. The
 * records then go in one batch with their audit event. Running it again finds
 * nothing and does nothing.
 */
async function erase(
  { db, workspaceId, actorUserId }: Scope,
  candidateId: string,
  reason: 'request' | 'retention'
): Promise<ErasureResult> {
  const found = await inventory(db, workspaceId, candidateId)
  if (!found) {
    return 'gone'
  }
  if (found.blocked) {
    return 'hired'
  }
  const files = await db
    .prepare(`SELECT object_key FROM recruitment_cvs
      WHERE workspace_id=?1 AND application_id IN ${APPS}`)
    .bind(workspaceId, candidateId)
    .all<{ object_key: string }>()
  const keys = files.results.map((file) => file.object_key)
  const bucket = env.RECRUITMENT_CV_BUCKET
  const prefix = `${encodeURIComponent(workspaceId)}/`
  try {
    for (const key of keys) {
      if (!bucket || !key.startsWith(prefix)) {
        return 'file_failed'
      }
      await bucket.delete(key)
    }
  } catch {
    return 'file_failed'
  }
  const guard = `EXISTS (SELECT 1 FROM recruitment_candidates WHERE workspace_id=?1 AND id=?2)
    AND NOT ${HIRED}`
  function run(sql: string, ...more: Array<string>) {
    return db.prepare(sql).bind(workspaceId, candidateId, ...more)
  }
  try {
    const results = await db.batch([
      // The guard repeats the ids as plain parameters for the shared statement.
      auditStatement(
        db,
        {
          workspaceId,
          actorUserId,
          type: 'recruitment.person_deleted',
          targetType: 'recruitment_candidate',
          targetId: candidateId,
          metadata: { reason, ...found.counts }
        },
        {
          sql: `EXISTS (SELECT 1 FROM recruitment_candidates WHERE workspace_id=? AND id=?)
            AND NOT EXISTS (SELECT 1 FROM hr_employees WHERE workspace_id=? AND candidate_id=?)
            AND NOT EXISTS (SELECT 1 FROM recruitment_applications
              WHERE workspace_id=? AND candidate_id=? AND stage='hired')`,
          params: [
            workspaceId,
            candidateId,
            workspaceId,
            candidateId,
            workspaceId,
            candidateId
          ]
        }
      ),
      run(`DELETE FROM recruitment_saved_filters WHERE ${FILTERS} AND ${guard}`),
      // An interview only this person was in; a shared one stays for the others.
      run(`DELETE FROM recruitment_interviews WHERE workspace_id=?1 AND id IN (
          SELECT interview_id FROM recruitment_interview_participants
          WHERE workspace_id=?1 AND application_id IN ${APPS})
        AND id NOT IN (SELECT interview_id FROM recruitment_interview_participants
          WHERE workspace_id=?1 AND application_id NOT IN ${APPS}) AND ${guard}`),
      run(
        `DELETE FROM recruitment_cvs WHERE workspace_id=?1 AND application_id IN ${APPS}
          AND object_key IN (SELECT value FROM json_each(?3))`,
        JSON.stringify(keys)
      ),
      run(
        `UPDATE recruitment_data_requests SET
          status=CASE kind WHEN 'deletion' THEN 'completed' ELSE 'declined' END,
          decline_reason=CASE kind WHEN 'deletion' THEN NULL ELSE 'erased' END,
          closed_by_user_id=?3,closed_at=?4
          WHERE workspace_id=?1 AND candidate_id=?2 AND status='open' AND ${guard}`,
        actorUserId,
        new Date().toISOString()
      ),
      // Send evidence carries the address; the messages themselves cascade.
      run(`DELETE FROM email_deliveries WHERE workspace_id=?1 AND purpose='recruitment'
        AND reference_id IN (SELECT id FROM recruitment_messages
          WHERE workspace_id=?1 AND candidate_id=?2) AND ${guard}`),
      // Everything else about the person cascades from this row.
      run(`DELETE FROM recruitment_candidates
        WHERE workspace_id=?1 AND id=?2 AND NOT ${HIRED}`)
    ])
    return results.at(-1)?.meta.changes ? 'done' : 'changed'
  } catch {
    // For example a CV uploaded meanwhile: the whole batch rolled back.
    return 'changed'
  }
}

function monthsAgo(months: number): string {
  const date = new Date()
  date.setUTCMonth(date.getUTCMonth() - months)
  return date.toISOString()
}

/**
 * People whose every application ended without a hire longer ago than the
 * company's period. A pool member waits the pool period on top, and is kept
 * while none is set; so is someone with an open access request.
 */
async function expired(
  db: D1Database,
  workspaceId: string,
  settings: PrivacySettings
): Promise<Array<Expired>> {
  const months = settings.unsuccessfulMonths
  if (months === null) {
    return []
  }
  const { results } = await db
    .prepare(`SELECT c.id,c.full_name AS name,
      EXISTS (SELECT 1 FROM recruitment_talent_pool p
        WHERE p.workspace_id=c.workspace_id AND p.candidate_id=c.id) AS pooled,
      MAX(COALESCE((SELECT MAX(h.created_at) FROM recruitment_stage_history h
        WHERE h.workspace_id=a.workspace_id AND h.application_id=a.id
        AND h.to_stage=a.stage),a.updated_at)) AS closed
      FROM recruitment_candidates c JOIN recruitment_applications a
        ON a.workspace_id=c.workspace_id AND a.candidate_id=c.id
      WHERE c.workspace_id=?1
      AND NOT EXISTS (SELECT 1 FROM recruitment_applications o WHERE o.workspace_id=?1
        AND o.candidate_id=c.id AND o.stage NOT IN ('rejected','withdrawn'))
      AND NOT EXISTS (SELECT 1 FROM hr_employees e
        WHERE e.workspace_id=?1 AND e.candidate_id=c.id)
      AND NOT EXISTS (SELECT 1 FROM recruitment_data_requests r WHERE r.workspace_id=?1
        AND r.candidate_id=c.id AND r.kind='access' AND r.status='open')
      GROUP BY c.id HAVING closed < CASE WHEN pooled THEN ?3 ELSE ?2 END
      ORDER BY closed,c.id LIMIT ?4`)
    .bind(
      workspaceId,
      monthsAgo(months),
      settings.poolMonths === null ? '' : monthsAgo(months + settings.poolMonths),
      BATCH + 1
    )
    .all<{ id: string; name: string; pooled: number; closed: string }>()
  return results.map((row) => ({
    id: row.id,
    name: row.name,
    closedOn: row.closed.slice(0, 10),
    pooled: row.pooled === 1
  }))
}

export async function previewRetention(slug: string): Promise<RetentionPreview> {
  const { db, workspaceId } = await scope(slug)
  const settings = await readSettings(db, workspaceId)
  const people = await expired(db, workspaceId, settings)
  const previewed: Array<ExpiredPreview> = []
  for (const person of people.slice(0, BATCH)) {
    const found = await inventory(db, workspaceId, person.id)
    if (found) {
      previewed.push({ ...person, counts: found.counts, token: found.token })
    }
  }
  return {
    revision: settings.revision,
    people: previewed,
    more: people.length > BATCH
  }
}

/** Deletes only the previewed people who are unchanged and still past the period. */
export async function runRetention(
  input: RunRetentionInput
): Promise<Array<RetentionResult>> {
  const context = await scope(input.workspaceSlug)
  const { db, workspaceId } = context
  const items = new Map(input.items.map((item) => [item.id, item.token]))
  if (!input.confirmed || items.size === 0 || items.size > BATCH) {
    throw new Error('Validation: preview and confirm the deletion')
  }
  const results: Array<RetentionResult> = []
  for (const [id, token] of items) {
    const settings = await readSettings(db, workspaceId)
    const due = await expired(db, workspaceId, settings)
    const found = await inventory(db, workspaceId, id)
    if (!found) {
      results.push({ id, result: 'gone' })
      continue
    }
    const unchanged =
      settings.revision === input.revision &&
      found.token === token &&
      due.some((person) => person.id === id)
    results.push({
      id,
      result: unchanged ? await erase(context, id, 'retention') : 'changed'
    })
  }
  return results
}

export async function findPeople(input: SearchInput): Promise<Array<Person>> {
  const { db, workspaceId } = await scope(input.workspaceSlug)
  const search = clean(input.search, 150)
  if (search.length < 2) {
    return []
  }
  const { results } = await db
    .prepare(`SELECT id,full_name AS name,email,phone FROM recruitment_candidates
      WHERE workspace_id=? AND instr(lower(full_name || ' ' || email || ' ' || phone),lower(?))>0
      ORDER BY created_at DESC,id LIMIT 10`)
    .bind(workspaceId, search)
    .all<Person>()
  return results
}

export async function openRequest(input: OpenInput): Promise<void> {
  const { db, workspaceId, actorUserId } = await scope(input.workspaceSlug)
  const received = Date.parse(`${input.receivedOn}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn) || Number.isNaN(received)) {
    throw new Error('Validation: enter the day the request arrived')
  }
  const { responseDays } = await readSettings(db, workspaceId)
  const due =
    responseDays === null
      ? null
      : new Date(received + responseDays * 86_400_000).toISOString().slice(0, 10)
  const id = crypto.randomUUID()
  await db.batch([
    db
      .prepare(`INSERT INTO recruitment_data_requests
        (id,workspace_id,kind,candidate_id,received_on,due_on,created_by_user_id,created_at)
        SELECT ?,workspace_id,?,id,?,?,?,? FROM recruitment_candidates
        WHERE workspace_id=? AND id=? ON CONFLICT DO NOTHING`)
      .bind(
        id,
        input.kind,
        input.receivedOn,
        due,
        actorUserId,
        new Date().toISOString(),
        workspaceId,
        input.candidateId
      ),
    auditStatement(
      db,
      {
        workspaceId,
        actorUserId,
        type: 'recruitment.data_request_opened',
        targetType: 'recruitment_data_request',
        targetId: id,
        metadata: { kind: input.kind }
      },
      { sql: 'changes()=1', params: [] }
    )
  ])
}

async function openedRequest(
  context: Scope,
  requestId: string,
  kind?: 'access' | 'deletion'
) {
  const row = await context.db
    .prepare(`SELECT kind,candidate_id,status FROM recruitment_data_requests
      WHERE workspace_id=? AND id=?`)
    .bind(context.workspaceId, requestId)
    .first<{ kind: string; candidate_id: string; status: string }>()
  if (!row || (kind && row.kind !== kind)) {
    throw new Error('Request unavailable')
  }
  return row
}

export async function previewErasure(input: RequestInput): Promise<Erasure | null> {
  const context = await scope(input.workspaceSlug)
  const row = await openedRequest(context, input.requestId, 'deletion')
  return inventory(context.db, context.workspaceId, row.candidate_id)
}

export async function runErasure(input: EraseInput): Promise<ErasureResult> {
  const context = await scope(input.workspaceSlug)
  const row = await openedRequest(context, input.requestId, 'deletion')
  if (row.status !== 'open') {
    return row.status === 'completed' ? 'gone' : 'changed'
  }
  if (!input.verified) {
    throw new Error('Validation: confirm the identity check')
  }
  const current = await inventory(context.db, context.workspaceId, row.candidate_id)
  if (current && current.token !== input.token) {
    return 'changed'
  }
  return erase(context, row.candidate_id, 'request')
}

function close(
  { db, workspaceId, actorUserId }: Scope,
  requestId: string,
  status: 'completed' | 'declined',
  reason: string | null
) {
  return db.batch([
    db
      .prepare(`UPDATE recruitment_data_requests
        SET status=?,decline_reason=?,closed_by_user_id=?,closed_at=?
        WHERE workspace_id=? AND id=? AND status='open'`)
      .bind(
        status,
        reason,
        actorUserId,
        new Date().toISOString(),
        workspaceId,
        requestId
      ),
    auditStatement(
      db,
      {
        workspaceId,
        actorUserId,
        type: 'recruitment.data_request_closed',
        targetType: 'recruitment_data_request',
        targetId: requestId,
        metadata: { status }
      },
      { sql: 'changes()=1', params: [] }
    )
  ])
}

/** The administrator handed the copy over; nothing is sent from here. */
export async function completeAccess(input: VerifiedInput): Promise<void> {
  const context = await scope(input.workspaceSlug)
  await openedRequest(context, input.requestId, 'access')
  if (!input.verified) {
    throw new Error('Validation: confirm the identity check')
  }
  await close(context, input.requestId, 'completed', null)
}

export async function declineRequest(input: DeclineInput): Promise<void> {
  const context = await scope(input.workspaceSlug)
  await openedRequest(context, input.requestId)
  await close(context, input.requestId, 'declined', input.reason)
}

const perApplication = {
  history: `SELECT from_stage,to_stage,reason,note,due_on,created_at
    FROM recruitment_stage_history`,
  activities: `SELECT kind,details,scheduled_at,score,offer_status,criteria,created_at
    FROM recruitment_hiring_activities`,
  contacts: `SELECT channel,outcome,call_back_on,created_at FROM recruitment_contact_attempts`,
  followUps: `SELECT next_action,due_on,outcome,completed_at FROM recruitment_follow_ups`,
  tests: `SELECT name,score,max_score,created_at FROM recruitment_test_results`,
  offers: `SELECT version,currency,basic,housing,transport,other,start_on,terms,state,
    created_at,answered_at FROM recruitment_offers`,
  consent: `SELECT notice_version,policy_url,consented_at FROM recruitment_consents`
}

/**
 * A copy of what this company holds about one person, without staff identities.
 * A file that cannot be read fails the whole export. The audit event is written
 * before the copy is returned.
 */
export async function exportPerson(input: VerifiedInput): Promise<{ json: string }> {
  const context = await scope(input.workspaceSlug)
  const { db, workspaceId, actorUserId } = context
  const request = await openedRequest(context, input.requestId, 'access')
  if (!input.verified || request.status !== 'open') {
    throw new Error('Validation: confirm the identity check')
  }
  const id = request.candidate_id
  async function all(sql: string, key: string) {
    const read = await db
      .prepare(sql)
      .bind(workspaceId, key)
      .all<Record<string, string | number | null>>()
    return read.results
  }
  const person = await db
    .prepare(`SELECT full_name,email,phone,created_at FROM recruitment_candidates
      WHERE workspace_id=? AND id=?`)
    .bind(workspaceId, id)
    .first()
  if (!person) {
    throw new Error('Request unavailable')
  }
  const rows = await db
    .prepare(`SELECT a.id,j.title AS job,a.stage,a.utm_source,a.utm_medium,a.utm_campaign,
      a.utm_content,a.created_at,v.object_key,v.status AS cv_status
      FROM recruitment_applications a
      JOIN recruitment_jobs j ON j.id=a.job_id AND j.workspace_id=a.workspace_id
      LEFT JOIN recruitment_cvs v ON v.workspace_id=a.workspace_id AND v.application_id=a.id
      WHERE a.workspace_id=? AND a.candidate_id=?`)
    .bind(workspaceId, id)
    .all<
      Record<string, string> & {
        id: string
        object_key: string | null
        cv_status: string | null
      }
    >()
  const applications = []
  for (const {
    id: applicationId,
    object_key: key,
    cv_status: cvStatus,
    ...application
  } of rows.results) {
    const records = []
    for (const [name, sql] of Object.entries(perApplication)) {
      const found = await all(
        `${sql} WHERE workspace_id=? AND application_id=?`,
        applicationId
      )
      records.push([name, found] as const)
    }
    let cvPdfBase64 = ''
    // A file that has not passed the scan is never handed out, only reported.
    if (key && cvStatus === 'clean') {
      const file = key.startsWith(`${encodeURIComponent(workspaceId)}/`)
        ? await env.RECRUITMENT_CV_BUCKET?.get(key)
        : null
      if (!file) {
        throw new Error('Document unavailable')
      }
      cvPdfBase64 = Buffer.from(await file.arrayBuffer()).toString('base64')
    }
    applications.push({
      ...application,
      ...Object.fromEntries(records),
      cvStatus: cvStatus ?? 'none',
      cvPdfBase64
    })
  }
  const data = {
    person,
    applications,
    talentPool: await all(
      'SELECT added_at FROM recruitment_talent_pool WHERE workspace_id=? AND candidate_id=?',
      id
    ),
    invitations: await all(
      `SELECT j.title AS job,i.created_at FROM recruitment_job_invitations i
        JOIN recruitment_jobs j ON j.id=i.job_id AND j.workspace_id=i.workspace_id
        WHERE i.workspace_id=? AND i.candidate_id=?`,
      id
    ),
    messages: await all(
      `SELECT j.title AS job,m.template,m.status,m.send_at,m.sent_at FROM recruitment_messages m
        JOIN recruitment_jobs j ON j.id=m.job_id AND j.workspace_id=m.workspace_id
        WHERE m.workspace_id=? AND m.candidate_id=?`,
      id
    ),
    employeeFile: await all(
      `SELECT full_name,email,phone,title,department,start_date,created_at
        FROM hr_employees WHERE workspace_id=? AND candidate_id=?`,
      id
    )
  }
  await auditStatement(db, {
    workspaceId,
    actorUserId,
    type: 'recruitment.person_exported',
    targetType: 'recruitment_candidate',
    targetId: id,
    metadata: { applications: applications.length }
  }).run()
  return { json: JSON.stringify(data, null, 2) }
}
