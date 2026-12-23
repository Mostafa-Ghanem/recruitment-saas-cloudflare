/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack's promise-returning server-function boundary serializes validation failures as thrown errors. The Effect permission gate executes before D1 access. */
import { CANDIDATE_ROOM, roomArgs } from './recruitment-limits'
import { recruitmentLimits } from './recruitment-plan-limits'
import {
  findPerson,
  IMPORT_BATCH,
  readRow,
  type Person,
  type RowFields
} from '../candidate-import'
import { phoneSpellings } from '../recruitment-phone'
import {
  type ImportInput,
  type ImportJob,
  type ImportMatch,
  type ImportRowResult
} from './candidate-import'
import { authorizedWorkspace } from './recruitment.effects'

type Input = ImportInput
type Row = Input['rows'][number]
type Known = Person & { applied: boolean }
/** One application to write, with its candidate when the person is new. */
type Write = RowFields & {
  row: number
  applicationId: string
  candidateId: string
  historyId: string
  create: 0 | 1
}

export async function loadImportJobsHandler(input: {
  workspaceSlug: string
}): Promise<Array<ImportJob>> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const jobs = await db
    .prepare(`SELECT id,title,status FROM recruitment_jobs WHERE workspace_id=?
      ORDER BY created_at DESC,id DESC LIMIT 500`)
    .bind(workspaceId)
    .all<ImportJob>()
  return jobs.results
}

/** Candidates sharing an email or a phone, however the phone was stored. */
async function knownPeople(
  db: D1Database,
  workspaceId: string,
  jobId: string,
  rows: ReadonlyArray<RowFields>
): Promise<Array<Known>> {
  const emails = rows.flatMap((row) => row.email || [])
  const phones = rows.flatMap((row) => phoneSpellings(row.phone))
  // One JSON parameter per list stays inside D1's bound-parameter limit, and
  // the non-empty conditions let SQLite use the partial unique indexes.
  const lookups = (
    [
      ['email', emails],
      ['phone', phones]
    ] as const
  ).map(([column, values]) =>
    db
      .prepare(`SELECT c.id,c.full_name AS fullName,c.email,c.phone,
        EXISTS(SELECT 1 FROM recruitment_applications a WHERE
          a.workspace_id=c.workspace_id AND a.job_id=? AND a.candidate_id=c.id) AS applied
        FROM recruitment_candidates c WHERE c.workspace_id=? AND c.${column}<>''
        AND c.${column} IN (SELECT value FROM json_each(?))
        ORDER BY c.created_at,c.id`)
      .bind(jobId, workspaceId, JSON.stringify(values))
  )
  const found = await db.batch<Person & { applied: number }>(lookups)
  const people = new Map<string, Known>()
  for (const person of found.flatMap((result) => result.results)) {
    people.set(person.id, { ...person, applied: person.applied === 1 })
  }
  return [...people.values()]
}

function matchOf({ id, fullName, email, applied }: Known): ImportMatch {
  return { id, fullName, email, applied }
}

type Plan = { result: ImportRowResult; person?: Known }

/** Decides one row. A write is planned only when nothing is left to ask. */
function planRow(row: Row, fields: RowFields, people: ReadonlyArray<Known>): Plan {
  const { match, possible } = findPerson(fields, people)
  const decision = row.decision
  const chosen =
    match ??
    (decision?.kind === 'same'
      ? possible.find((person) => person.id === decision.candidateId)
      : undefined)
  if (chosen) {
    const status = chosen.applied ? 'applied' : 'existing'
    return {
      result: { row: row.row, status, matches: [matchOf(chosen)] },
      person: chosen
    }
  }
  if (possible.length > 0 && decision?.kind !== 'new') {
    const matches = possible.slice(0, 20).map(matchOf)
    return { result: { row: row.row, status: 'review', matches } }
  }
  return { result: { row: row.row, status: 'new', matches: [] } }
}

async function writeRows(
  db: D1Database,
  scope: { workspaceId: string; jobId: string; actorUserId: string },
  writes: ReadonlyArray<Write>,
  limit: number | null
): Promise<Set<string>> {
  const { workspaceId, jobId, actorUserId } = scope
  const now = new Date().toISOString()
  const payload = JSON.stringify(writes)
  // Each statement writes only what the one before it really created, so a
  // repeated or concurrent request adds nothing and leaves no partial record.
  await db.batch([
    db
      .prepare(`INSERT INTO recruitment_candidates
        (id,workspace_id,full_name,email,phone,created_at)
        SELECT json_extract(value,'$.candidateId'),?,json_extract(value,'$.fullName'),
          json_extract(value,'$.email'),json_extract(value,'$.phone'),?
        FROM (SELECT value,row_number() OVER (ORDER BY key) AS slot FROM json_each(?)
          WHERE json_extract(value,'$.create')=1)
        WHERE ? IS NULL OR slot<=?-(SELECT count(*) FROM recruitment_candidates
          WHERE workspace_id=?)
        ON CONFLICT DO NOTHING`)
      .bind(workspaceId, now, payload, limit, limit, workspaceId),
    db
      .prepare(`INSERT INTO recruitment_applications
        (id,workspace_id,job_id,candidate_id,stage,created_at,updated_at)
        SELECT json_extract(r.value,'$.applicationId'),c.workspace_id,?,c.id,'new',?,?
        FROM json_each(?) r JOIN recruitment_candidates c
          ON c.workspace_id=? AND c.id=json_extract(r.value,'$.candidateId')
        WHERE true ON CONFLICT DO NOTHING`)
      .bind(jobId, now, now, payload, workspaceId),
    db
      .prepare(`INSERT INTO recruitment_stage_history
        (id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at)
        SELECT json_extract(r.value,'$.historyId'),a.workspace_id,a.id,NULL,'new',?,?
        FROM json_each(?) r JOIN recruitment_applications a
          ON a.workspace_id=? AND a.id=json_extract(r.value,'$.applicationId')`)
      .bind(actorUserId, now, payload, workspaceId)
  ])
  const added = await db
    .prepare(`SELECT id FROM recruitment_applications WHERE workspace_id=?
      AND id IN (SELECT json_extract(value,'$.applicationId') FROM json_each(?))`)
    .bind(workspaceId, payload)
    .all<{ id: string }>()
  return new Set(added.results.map((row) => row.id))
}

/**
 * Checks a batch of rows, or writes it. Every row is validated and matched
 * again here. The same request may be sent twice: a person already in the job
 * is reported as `applied`, never added again.
 */
export async function importCandidatesHandler(
  input: Input
): Promise<Array<ImportRowResult>> {
  if (input.rows.length === 0 || input.rows.length > IMPORT_BATCH) {
    throw new Error('Validation: too many rows in one request')
  }
  const { workspaceId, actorUserId, db } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const job = await db
    .prepare('SELECT id FROM recruitment_jobs WHERE workspace_id=? AND id=?')
    .bind(workspaceId, input.jobId)
    .first()
  if (!job) {
    throw new Error('Validation: the selected job is unavailable')
  }
  const results: Array<ImportRowResult> = []
  const valid: Array<{ row: Row; fields: RowFields }> = []
  for (const row of input.rows) {
    const read = readRow(row)
    if (read.ok) {
      valid.push({ row, fields: read.fields })
    } else {
      results.push({ row: row.row, status: 'invalid', problem: read.problem })
    }
  }

  const { candidates: candidateLimit } = await recruitmentLimits(workspaceId)

  async function run(rows: typeof valid, attempt: number): Promise<void> {
    if (rows.length === 0) {
      return
    }
    const people = await knownPeople(
      db,
      workspaceId,
      input.jobId,
      rows.map((item) => item.fields)
    )
    const writes: Array<Write & { source: (typeof valid)[number] }> = []
    for (const source of rows) {
      const { row, fields } = source
      const { result, person } = planRow(row, fields, people)
      const write = result.status === 'new' || result.status === 'existing'
      if (!input.commit || !write) {
        results.push(result)
      } else {
        const candidateId = person?.id ?? crypto.randomUUID()
        writes.push({
          ...fields,
          row: row.row,
          source,
          applicationId: crypto.randomUUID(),
          candidateId,
          historyId: crypto.randomUUID(),
          create: person ? 0 : 1
        })
        // Later rows of this request see this person as already in the job.
        if (person) {
          person.applied = true
        } else {
          people.push({ ...fields, id: candidateId, applied: true })
        }
      }
    }
    if (writes.length === 0) {
      return
    }
    const added = await writeRows(
      db,
      { workspaceId, jobId: input.jobId, actorUserId },
      writes.map(({ source: _source, ...write }) => write),
      candidateLimit
    )
    let missed = writes.filter((write) => !added.has(write.applicationId))
    for (const write of writes) {
      if (added.has(write.applicationId)) {
        results.push({ row: write.row, status: 'added', matches: [] })
      }
    }
    const room = await db
      .prepare(`SELECT 1 WHERE ${CANDIDATE_ROOM}`)
      .bind(...roomArgs(candidateLimit, workspaceId))
      .first()
    if (!room) {
      const refused = missed.filter((write) => write.create === 1)
      const ids = new Set(refused.map((write) => write.candidateId))
      // A repeat of a refused row was planned as already in the job.
      for (const [index, result] of results.entries()) {
        if (result.status === 'applied' && ids.has(result.matches[0]?.id ?? '')) {
          results[index] = { row: result.row, status: 'invalid', problem: 'limit' }
        }
      }
      for (const write of refused) {
        results.push({ row: write.row, status: 'invalid', problem: 'limit' })
      }
      missed = missed.filter((write) => write.create !== 1)
    }
    // Someone else added the same person meanwhile: match those rows again.
    if (missed.length > 0 && attempt > 1) {
      throw new Error('Import conflict: try again')
    }
    await run(
      missed.map((write) => write.source),
      attempt + 1
    )
  }
  await run(valid, 1)
  return results
}
