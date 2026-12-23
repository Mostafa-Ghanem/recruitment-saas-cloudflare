/* oxlint-disable effect/noThrowStatement, effect/noNodeBuiltinImport, anti-slop/no-runtime-typeof, typescript/no-base-to-string -- A preload that reads whatever fetch is given. */
// Preloaded into the E2E server only, by the configured runs of the
// recruitment specs: stands in for Turnstile verification, the CV scanner and
// Brevo, whose test mailbox is the file BREVO_STUB_MAILBOX. While
// `<mailbox>.down` exists Brevo answers 503; an address holding "timeout" is
// taken but never answered. A Turnstile token passes when it starts with "ok". A file holding
// "scan:<what>" gets that verdict (clean without it), error, timeout or later.
import { appendFileSync, existsSync } from 'node:fs'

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
    // The synthetic file says what the scanner should do with it.
    const [, verdict = 'clean'] =
      /scan:(\w+)/.exec(new TextDecoder().decode(init.body)) ?? []
    if (verdict === 'error') {
      return new Response('down', { status: 500 })
    }
    if (verdict === 'timeout') {
      throw new DOMException('timed out', 'TimeoutError')
    }
    if (verdict === 'later') {
      return new Response(null, { status: 202 })
    }
    return Response.json({ verdict })
  }
  if (url === 'https://api.brevo.com/v3/smtp/email') {
    const mailbox = process.env.BREVO_STUB_MAILBOX
    if (existsSync(`${mailbox}.down`)) {
      return new Response('unavailable', { status: 503 })
    }
    const mail = JSON.parse(String(init.body))
    appendFileSync(mailbox, `${JSON.stringify(mail)}\n`)
    if (mail.to[0].email.includes('timeout')) {
      throw new DOMException('timed out', 'TimeoutError')
    }
    return Response.json({ messageId: `<${crypto.randomUUID()}@stub>` })
  }
  return real(input, init)
}
