/* oxlint-disable effect/noAsyncFunction, effect/noTernary -- Native Worker fetch and static asset response boundary. */
import app from '../../apps/web/dist/server/worker.js'

const types = new Map(
  Object.entries({
    js: 'text/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8',
    svg: 'image/svg+xml',
    png: 'image/png',
    webp: 'image/webp',
    woff2: 'font/woff2',
    woff: 'font/woff',
    json: 'application/json',
    md: 'text/markdown; charset=utf-8',
    txt: 'text/plain; charset=utf-8'
  })
)

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const path = url.pathname
    if (path === '/') {
      return Response.redirect(`${url.origin}/workspaces/hireflow/recruitment`, 302)
    }
    if (path === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /')
    }
    if (
      /^\/(assets|images|flags|agent-docs)\//.test(path) ||
      ['/llms.txt', '/llms-full.txt'].includes(path)
    ) {
      const type = types.get(path.split('.').pop())
      if (!type || path.length > 480) {
        return new Response(null, { status: 404 })
      }
      const asset = await env.STATIC.get(path.slice(1))
      return new Response(asset?.body, {
        status: asset ? 200 : 404,
        headers: {
          'Content-Type': type,
          'Cache-Control': asset ? 'public, max-age=3600' : 'no-store',
          'X-Content-Type-Options': 'nosniff'
        }
      })
    }
    if (
      /^\/api\/auth\/(sign-up|forget-password|request-password-reset|sign-in\/social|organization\/create)/i.test(
        path
      )
    ) {
      return new Response('Private staging', { status: 403 })
    }
    const response = await app.fetch(request, env, ctx)
    if (response.status === 101) {
      return response
    }
    const headers = new Headers(response.headers)
    headers.set('X-Robots-Tag', 'noindex, nofollow')
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    })
  }
}
