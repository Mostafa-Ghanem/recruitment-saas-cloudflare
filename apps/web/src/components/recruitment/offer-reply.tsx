import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  decideOfferLink,
  previewOfferLink,
  type OfferPreview
} from '@/lib/server/offer-links'
import { OfferDetails } from './offer-details'
import { offerWords } from './offer-words'

type Decision = 'accepted' | 'declined'

export function OfferReply({
  workspaceSlug,
  ar = true
}: {
  workspaceSlug: string
  ar?: boolean
}) {
  const [token, setToken] = useState('')
  useEffect(() => {
    function readHash() {
      const match = /^#offer=([0-9a-f-]{72})$/.exec(window.location.hash)
      setToken(match?.[1] ?? '')
    }
    readHash()
    window.addEventListener('hashchange', readHash)
    return () => window.removeEventListener('hashchange', readHash)
  }, [])
  if (!token) {
    return null
  }
  return <Reply key={token} ar={ar} token={token} workspaceSlug={workspaceSlug} />
}

function Reply({
  ar,
  token,
  workspaceSlug
}: {
  ar: boolean
  token: string
  workspaceSlug: string
}) {
  const [offer, setOffer] = useState<OfferPreview | null>()
  const [choice, setChoice] = useState<Decision>()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!token) {
      return
    }
    let current = true
    void previewOfferLink({ data: { workspaceSlug, token } }).then(
      (value) => {
        if (current) {
          setOffer(value)
        }
        return value
      },
      () => {
        if (current) {
          setError(true)
        }
      }
    )
    return () => {
      current = false
    }
  }, [token, workspaceSlug])
  if (!token) {
    return null
  }

  const words = offerWords[ar ? 'ar' : 'en']
  const accept = ar ? 'قبول العرض' : 'Accept offer'
  const decline = ar ? 'رفض العرض' : 'Decline offer'
  const accepted = ar ? 'تم تسجيل قبولك للعرض.' : 'Your acceptance was recorded.'
  const declined = ar ? 'تم تسجيل رفضك للعرض.' : 'Your decline was recorded.'
  async function confirm() {
    if (!choice || busy) {
      return
    }
    setBusy(true)
    // oxlint-disable-next-line effect/noTryCatch -- do not expose public server errors
    try {
      if (await decideOfferLink({ data: { workspaceSlug, token, decision: choice } })) {
        setDone(true)
      }
      setOffer(null)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="mx-auto mb-6 grid max-w-xl gap-4 rounded-2xl border bg-card p-6 shadow-sm"
      aria-live="polite"
    >
      <h2 className="text-xl font-bold">{ar ? 'العرض الوظيفي' : 'Job offer'}</h2>
      {error && (
        <p role="alert">
          {ar
            ? 'تعذر تأكيد النتيجة. تواصل مع الشركة.'
            : 'Could not confirm the result. Contact the employer.'}
        </p>
      )}
      {done && (
        <p>{choice === 'accepted' ? `${accepted} ${words.notContract}` : declined}</p>
      )}
      {!done && !error && offer === undefined && (
        <p>{ar ? 'جارٍ التحقق…' : 'Checking…'}</p>
      )}
      {!done && !error && offer && (
        <>
          <strong dir="auto">
            {offer.company} · {offer.job}
          </strong>
          <OfferDetails offer={offer} ar={ar} t={words} />
          {offer.conditions.length > 0 && (
            <div className="grid gap-1">
              <h3 className="font-medium">{words.conditions}</h3>
              <ul className="list-disc ps-5">
                {offer.conditions.map((label) => (
                  <li key={label}>
                    <bdi className="wrap-anywhere">{label}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-sm text-muted-foreground">{words.notContract}</p>
          <p>
            {ar ? 'صالح حتى ' : 'Expires '}
            {new Date(offer.expiresAt).toLocaleString(ar ? 'ar' : 'en')}
          </p>
          {choice ? (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void confirm()}>
                {ar ? 'تأكيد ' : 'Confirm · '}
                {choice === 'accepted' ? accept : decline}
              </Button>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => setChoice(undefined)}
              >
                {ar ? 'رجوع' : 'Back'}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setChoice('accepted')}>{accept}</Button>
              <Button variant="outline" onClick={() => setChoice('declined')}>
                {decline}
              </Button>
            </div>
          )}
        </>
      )}
      {!done && !error && offer === null && (
        <p>
          {ar
            ? 'هذا الرابط لم يعد صالحًا. تواصل مع الشركة إذا كنت تنتظر عرضًا.'
            : 'This link no longer works. Contact the company if you expect an offer.'}
        </p>
      )}
    </section>
  )
}
