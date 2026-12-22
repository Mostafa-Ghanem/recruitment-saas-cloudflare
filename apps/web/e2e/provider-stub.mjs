/* oxlint-disable anti-slop/no-runtime-typeof, typescript/no-base-to-string -- A preload that reads whatever fetch is given. */
// Preloaded into the E2E server only, by the configured run of
// recruitment-privacy.spec.ts: stands in for Turnstile verification and the CV
// scanner. A Turnstile token passes when it starts with "ok".
const real = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : (input.url ?? String(input))
  if (url.startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) {
    const body = String(init?.body ?? '')
    const token = body.startsWith('{')
      ? JSON.parse(body).response
      : new URLSearchParams(body).get('response')
    return Response.json({
      success: String(token).startsWith('ok'),
      action: 'recruitment_apply',
      hostname: 'localhost'
    })
  }
  if (url.startsWith('https://scan.invalid/')) {
    return Response.json({ clean: true })
  }
  return real(input, init)
}
