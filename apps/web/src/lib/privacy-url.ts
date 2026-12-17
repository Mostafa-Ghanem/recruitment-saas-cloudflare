/**
 * The public-URL rule the careers page applies before it opens the
 * application form (`public-careers.effects.ts`): HTTPS, no credentials, no
 * fragment, and not a loopback host. The settings hub uses it to explain the
 * saved state and to refuse an unusable link before it reaches the server,
 * which re-checks it.
 */
export function isPublicPrivacyUrl(value: string): boolean {
  const url = URL.parse(value.trim())
  return (
    url?.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.hash &&
    url.hostname !== 'localhost' &&
    url.hostname !== '127.0.0.1' &&
    url.hostname.length > 3
  )
}
