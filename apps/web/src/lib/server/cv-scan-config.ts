/** The scanner URL that sends nothing out: the local agent claims files instead. */
export const PULL_SCAN_URL = 'defender://local'

/**
 * Whether scanner settings are usable. In pull mode the token alone hands out
 * files, so a short one is refused.
 */
export function cvScanConfigured(url: string | undefined, token: string | undefined) {
  const secret = token?.trim() ?? ''
  if (url === PULL_SCAN_URL) {
    return secret.length >= 43
  }
  const parsed = URL.parse(url ?? '')
  return Boolean(
    secret && parsed?.protocol === 'https:' && !parsed.username && !parsed.password
  )
}
