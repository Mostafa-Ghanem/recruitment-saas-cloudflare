// Private, single-workspace scanner endpoint. Only opaque lease IDs leave the worker.
function reply(status, body = null, headers = {}) {
  return new Response(body, { status, headers: { ...headers, 'Cache-Control': 'no-store' } })
}

async function handle(request, env) {
  const { DB, CVS, WORKSPACE_ID: workspace, AGENT_TOKEN: token } = env
  if (!workspace || !token || token.length < 43 || !DB || !CVS) return reply(503)
  if (request.method !== 'POST' || request.headers.get('Authorization') !== 'Bearer ' + token)
    return reply(403)
  const path = new URL(request.url).pathname
  const now = Date.now()
  if (path === '/claim') {
    const lease = crypto.randomUUID()
    const row = await DB.prepare(`
      UPDATE recruitment_cvs SET scan_lease=?, scan_after=?
      WHERE workspace_id=? AND scan_state='pending' AND scan_after<=?
        AND object_key=(SELECT object_key FROM recruitment_cvs
          WHERE workspace_id=? AND scan_state='pending' AND scan_after<=?
          ORDER BY scan_after,created_at LIMIT 1)
      RETURNING object_key,bytes,scan_digest`)
      .bind(lease, now + 300000, workspace, now, workspace, now).first()
    if (!row) return reply(204)
    if (!row.object_key.startsWith('/defender/' + encodeURIComponent(workspace) + '/') ||
        !/^[0-9a-f]{64}$/.test(row.scan_digest)) return reply(409)
    const file = await CVS.get(row.object_key)
    if (!file || file.size !== row.bytes) return reply(409)
    return reply(200, file.body, {
      'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
      'X-Lease': lease, 'X-Digest': row.scan_digest
    })
  }
  if (path !== '/result') return reply(404)
  const verdict = request.headers.get('X-Verdict')
  const lease = request.headers.get('X-Lease')
  const digest = request.headers.get('X-Digest')
  if (!['clean', 'blocked'].includes(verdict) ||
      !/^[0-9a-f-]{36}$/.test(lease) || !/^[0-9a-f]{64}$/.test(digest)) return reply(400)
  const result = await DB.prepare(`
    UPDATE recruitment_cvs SET scan_state=?,scan_lease=NULL,scan_after=0
    WHERE workspace_id=? AND scan_state='pending' AND scan_lease=?
      AND scan_digest=? AND scan_after>?`)
    .bind(verdict, workspace, lease, digest, now).run()
  return reply(result.meta.changes === 1 ? 204 : 409)
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env)
    } catch {
      return reply(503)
    }
  }
}
