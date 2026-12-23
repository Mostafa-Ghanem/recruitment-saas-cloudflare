/* oxlint-disable effect/noThrowStatement, effect/noNewError, effect/noTryCatch -- Worker server function boundaries */
import { Schema } from 'effect'
import { env } from 'cloudflare:workers'
import { auditStatement } from './audit-statement'
import { authorizedWorkspace } from './recruitment.effects'
import { cvScanConfigured, PULL_SCAN_URL } from './cv-scan-config'
import { type CvInput, type CvStatus } from './recruitment-cv'

const maxBytes = 2_097_152
/** A clean verdict later than this after submission is ignored. */
const verdictDeadlineMs = 24 * 60 * 60 * 1000
/** A record with no file this long after submission lost its upload. */
const uploadGraceMs = 5 * 60 * 1000
const Verdict = Schema.Literals(['clean', 'infected'])
const isReply = Schema.is(Schema.Struct({ verdict: Verdict }))
const isCallback = Schema.is(
  Schema.Struct({
    scanId: Schema.NonEmptyString,
    sha256: Schema.String,
    verdict: Verdict
  })
)

/** The provider-neutral scanner settings, or null: without them nothing is accepted. */
function scanner() {
  const bucket = env.RECRUITMENT_CV_BUCKET
  const url = env.RECRUITMENT_CV_SCAN_URL ?? ''
  const token = env.RECRUITMENT_CV_SCAN_TOKEN?.trim() ?? ''
  return bucket && cvScanConfigured(url, token)
    ? { bucket, url, token, pull: url === PULL_SCAN_URL }
    : null
}

async function sha256(value: BufferSource) {
  const digest = await crypto.subtle.digest('SHA-256', value)
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('')
}

/**
 * Validates an upload and describes its quarantine record. The record is written
 * first (`insert`), the file second (`storeCv`), so no stored file is ever
 * without a record that deletion can find.
 */
export async function prepareCv(
  db: D1Database,
  workspaceId: string,
  applicationId: string,
  cv: string
) {
  if (!scanner() || cv.length > Math.ceil(maxBytes / 3) * 4) {
    throw new Error('CV unavailable')
  }
  const raw = atob(cv)
  if (
    raw.length > maxBytes ||
    !raw.startsWith('%PDF-') ||
    !raw.trimEnd().endsWith('%%EOF')
  ) {
    throw new Error('Invalid PDF')
  }
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
  const key = `${encodeURIComponent(workspaceId)}/${crypto.randomUUID()}.pdf`
  const scanId = crypto.randomUUID()
  const now = new Date().toISOString()
  const insert = db
    .prepare(`INSERT INTO recruitment_cvs
      (workspace_id,application_id,object_key,bytes,created_at,status,sha256,scan_id,submitted_at)
      VALUES(?,?,?,?,?,'pending',?,?,?)`)
    .bind(
      workspaceId,
      applicationId,
      key,
      bytes.length,
      now,
      await sha256(bytes),
      scanId,
      now
    )
  return { insert, bytes, key, scanId }
}

/** Puts the recorded file in quarantine; a failure removes the record again. */
export async function storeCv(
  db: D1Database,
  prepared: Awaited<ReturnType<typeof prepareCv>>
) {
  const { bytes, key, scanId } = prepared
  const bucket = env.RECRUITMENT_CV_BUCKET
  if (!bucket) {
    throw new Error('Storage unavailable')
  }
  const forget = db.prepare('DELETE FROM recruitment_cvs WHERE scan_id=?').bind(scanId)
  try {
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: 'application/pdf',
        cacheControl: 'private, no-store'
      }
    })
  } catch {
    await forget.run()
    throw new Error('Unable to store document')
  }
  // The person or the document may have been deleted while the file was written.
  const kept = await db
    .prepare('SELECT 1 AS kept FROM recruitment_cvs WHERE scan_id=?')
    .bind(scanId)
    .first()
  if (!kept) {
    await bucket.delete(key)
    throw new Error('Document removed')
  }
}

/**
 * Records a verdict for one exact object. Only a pending file can become clean,
 * and only in time; infected always wins. Repeats change nothing. False when no
 * record matches this scan and content.
 */
async function applyVerdict(
  db: D1Database,
  scanId: string,
  hash: string,
  verdict: typeof Verdict.Type
) {
  const now = new Date().toISOString()
  const update =
    verdict === 'clean'
      ? db
          .prepare(`UPDATE recruitment_cvs SET status='clean',scanned_at=?
            WHERE scan_id=? AND sha256=? AND status='pending' AND submitted_at>?`)
          .bind(
            now,
            scanId,
            hash,
            new Date(Date.now() - verdictDeadlineMs).toISOString()
          )
      : db
          .prepare(`UPDATE recruitment_cvs SET status='rejected',scanned_at=?
            WHERE scan_id=? AND sha256=? AND status<>'rejected'`)
          .bind(now, scanId, hash)
  await update.run()
  return Boolean(
    await db
      .prepare('SELECT 1 AS found FROM recruitment_cvs WHERE scan_id=? AND sha256=?')
      .bind(scanId, hash)
      .first()
  )
}

/**
 * Hands a quarantined file to the scanner. A verdict may come in the reply or
 * later to `receiveVerdict`; a timeout, error or anything else leaves it pending.
 */
export async function scanCv(
  db: D1Database,
  workspaceId: string,
  applicationId: string
) {
  const config = scanner()
  const row = await db
    .prepare(`SELECT object_key,sha256,scan_id,submitted_at FROM recruitment_cvs
      WHERE workspace_id=? AND application_id=? AND status='pending' AND scan_id<>''`)
    .bind(workspaceId, applicationId)
    .first<{
      object_key: string
      sha256: string
      scan_id: string
      submitted_at: string
    }>()
  if (!config || !row) {
    return
  }
  try {
    const file = await config.bucket.get(row.object_key)
    if (!file) {
      if (Date.parse(row.submitted_at) < Date.now() - uploadGraceMs) {
        await db
          .prepare('DELETE FROM recruitment_cvs WHERE scan_id=?')
          .bind(row.scan_id)
          .run()
      }
      return
    }
    // The local agent claims it; nothing leaves the application.
    if (config.pull) {
      return
    }
    await db
      .prepare(
        "UPDATE recruitment_cvs SET submitted_at=? WHERE scan_id=? AND status='pending'"
      )
      .bind(new Date().toISOString(), row.scan_id)
      .run()
    const response = await fetch(config.url, {
      method: 'POST',
      body: new Uint8Array(await file.arrayBuffer()),
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/pdf',
        'X-Scan-Id': row.scan_id,
        'X-Content-SHA256': row.sha256
      },
      signal: AbortSignal.timeout(15_000)
    })
    const reply: unknown = response.status === 200 ? await response.json() : null
    if (isReply(reply)) {
      await applyVerdict(db, row.scan_id, row.sha256, reply.verdict)
    }
  } catch {
    // Fail closed: the file stays in quarantine and can be submitted again.
  }
}

async function authorized(request: Request, token: string) {
  const encode = new TextEncoder()
  // Comparing digests keeps the comparison independent of the secret's content.
  return (
    (await sha256(encode.encode(request.headers.get('Authorization') ?? ''))) ===
    (await sha256(encode.encode(`Bearer ${token}`)))
  )
}

/**
 * Pull mode: hands the local agent one pending file of any workspace. A claim
 * counts as a submission, so the verdict deadline starts now and a file that
 * keeps failing goes to the back of the queue.
 */
export async function claimCv(request: Request): Promise<Response> {
  const config = scanner()
  const db = env.DB
  if (!config?.pull || !db) {
    return new Response(null, { status: 503 })
  }
  if (!(await authorized(request, config.token))) {
    return new Response(null, { status: 401 })
  }
  const row = await db
    .prepare(`UPDATE recruitment_cvs SET submitted_at=?
      WHERE status='pending' AND scan_id=(SELECT scan_id FROM recruitment_cvs
        WHERE status='pending' AND scan_id<>'' ORDER BY submitted_at,created_at LIMIT 1)
      RETURNING workspace_id,object_key,sha256,scan_id,created_at`)
    .bind(new Date().toISOString())
    .first<{
      workspace_id: string
      object_key: string
      sha256: string
      scan_id: string
      created_at: string
    }>()
  if (!row?.object_key.startsWith(`${encodeURIComponent(row.workspace_id)}/`)) {
    return new Response(null, { status: 204 })
  }
  const file = await config.bucket.get(row.object_key)
  if (!file) {
    if (Date.parse(row.created_at) < Date.now() - uploadGraceMs) {
      await db
        .prepare('DELETE FROM recruitment_cvs WHERE scan_id=?')
        .bind(row.scan_id)
        .run()
    }
    return new Response(null, { status: 204 })
  }
  return new Response(await file.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Scan-Id': row.scan_id,
      'X-Content-SHA256': row.sha256
    }
  })
}

/** The scanner's later verdict, authenticated by the shared scanner token. */
export async function receiveVerdict(request: Request): Promise<Response> {
  const config = scanner()
  const db = env.DB
  if (!config || !db) {
    return new Response(null, { status: 503 })
  }
  if (!(await authorized(request, config.token))) {
    return new Response(null, { status: 401 })
  }
  const body: unknown = await request.json().catch(() => null)
  if (!isCallback(body)) {
    return new Response(null, { status: 400 })
  }
  const found = await applyVerdict(db, body.scanId, body.sha256, body.verdict)
  return new Response(null, { status: found ? 204 : 404 })
}

export async function handleCv(input: CvInput) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const bucket = env.RECRUITMENT_CV_BUCKET
  const ready = Boolean(scanner())
  const id = input.applicationId
  function read() {
    return db
      .prepare(`SELECT c.object_key,c.bytes,c.status,c.sha256 FROM recruitment_applications a
      LEFT JOIN recruitment_cvs c ON c.workspace_id=a.workspace_id AND c.application_id=a.id
      WHERE a.workspace_id=? AND a.id=?`)
      .bind(workspaceId, id)
      .first<{
        object_key: string | null
        bytes: number | null
        status: CvStatus | null
        sha256: string | null
      }>()
  }
  async function summary() {
    const current = await read()
    return {
      ready,
      bytes: current?.bytes ?? 0,
      status: current?.status ?? ('none' as const),
      cv: ''
    }
  }
  const row = await read()
  if (!row) {
    throw new Error('Application unavailable')
  }
  if (input.action === 'status') {
    return summary()
  }
  if (!bucket) {
    throw new Error('Storage unavailable')
  }
  if (input.action === 'upload') {
    if (row.object_key) {
      throw new Error('Document exists')
    }
    const prepared = await prepareCv(db, workspaceId, id, input.cv)
    await prepared.insert.run()
    await storeCv(db, prepared)
    await scanCv(db, workspaceId, id)
    return summary()
  }
  if (input.action === 'rescan') {
    await scanCv(db, workspaceId, id)
    return summary()
  }
  if (
    !row.object_key ||
    !row.object_key.startsWith(`${encodeURIComponent(workspaceId)}/`)
  ) {
    throw new Error('Document unavailable')
  }
  if (input.action === 'delete') {
    await bucket.delete(row.object_key)
    await db.batch([
      db
        .prepare(
          'DELETE FROM recruitment_cvs WHERE workspace_id=? AND application_id=? AND object_key=?'
        )
        .bind(workspaceId, id, row.object_key),
      auditStatement(
        db,
        {
          workspaceId,
          actorUserId,
          type: 'recruitment.cv_deleted',
          targetType: 'recruitment_application',
          targetId: id
        },
        { sql: 'changes()=1', params: [] }
      )
    ])
    return summary()
  }
  if (row.status !== 'clean') {
    throw new Error('Document not cleared')
  }
  const file = await bucket.get(row.object_key)
  if (!file) {
    throw new Error('Document unavailable')
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  // The verdict was for this content only.
  if ((await sha256(bytes)) !== row.sha256) {
    throw new Error('Document unavailable')
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return { ...(await summary()), cv: btoa(binary) }
}
