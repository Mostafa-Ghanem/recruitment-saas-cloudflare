import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { decideOfferServerFn, type Offer } from '@/lib/server/offers'
import { OfferConditions } from './offer-conditions'
import { OfferDetails } from './offer-details'
import { OfferDialog, type OfferRequest } from './offer-dialog'
import { ShareOffer } from './offer-sharing'
import { offerTone, offerWords, type OfferWords } from './offer-words'
import { useOffers, useOfferSave } from './use-offers'

/**
 * One application's offer, for recruiters: the version that counts, its
 * approval, link, answer and conditions, and the versions before it.
 */
export function OfferSection({
  workspaceSlug,
  actorId,
  applicationId,
  email,
  ar
}: {
  workspaceSlug: string
  actorId: string
  applicationId: string
  /** For the email draft; only recruiters hold it. */
  email: string
  ar: boolean
}) {
  const t = offerWords[ar ? 'ar' : 'en']
  const [request, setRequest] = useState<OfferRequest | null>(null)
  const query = useOffers(workspaceSlug, actorId, applicationId)
  const data = query.data
  const [newest, ...earlier] = data?.offers ?? []
  const atOffer = data?.stage === 'offer'
  // Before the offer stage there is nothing to record or show.
  if (data && !newest && !atOffer) {
    return null
  }
  return (
    <div data-offers className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">{t.title}</h4>
        {atOffer && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              setRequest({ kind: 'version', applicationId, current: newest })
            }
          >
            {newest ? t.newVersion : t.firstVersion}
          </Button>
        )}
      </div>
      {query.isPending && <output>{t.loading}</output>}
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2">
          {t.loadFailed}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void query.refetch()}
          >
            {t.retry}
          </Button>
        </div>
      )}
      {data && !newest && <p className="text-muted-foreground">{t.none}</p>}
      {data && newest && (
        <article
          data-offer={newest.version}
          className="grid min-w-0 gap-3 rounded-xl border border-border bg-card p-3 text-sm wrap-anywhere"
        >
          <OfferHeading offer={newest} ar={ar} t={t} />
          <OfferDetails offer={newest} ar={ar} t={t} />
          <OfferConditions
            workspaceSlug={workspaceSlug}
            conditions={newest.conditions}
            tracked={newest.state === 'accepted' || data.stage === 'hired'}
            canWaive={data.canApprove}
            t={t}
          />
          {atOffer && newest.state === 'pending' && !data.canApprove && (
            <p className="text-muted-foreground">{t.waitingAdmin}</p>
          )}
          {atOffer && newest.state === 'pending' && data.canApprove && (
            <OfferDecision
              workspaceSlug={workspaceSlug}
              offerId={newest.id}
              t={t}
              onReturn={() => setRequest({ kind: 'return', offerId: newest.id })}
            />
          )}
          {atOffer && newest.state === 'approved' && (
            <>
              <ShareOffer
                // A newer version must not keep showing this one's link.
                key={newest.id}
                workspaceSlug={workspaceSlug}
                offerId={newest.id}
                linkExpiresAt={data.linkExpiresAt}
                email={email}
                ar={ar}
              />
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="justify-self-start"
                onClick={() => setRequest({ kind: 'answer', offerId: newest.id })}
              >
                {t.answer}
              </Button>
            </>
          )}
          <p className="text-xs text-muted-foreground">{t.notContract}</p>
        </article>
      )}
      {earlier.length > 0 && (
        <details className="min-w-0 rounded-xl border border-border p-3 text-sm">
          <summary className="cursor-pointer">
            {t.earlier(earlier.length.toLocaleString(ar ? 'ar-EG' : 'en'))}
          </summary>
          <ul className="mt-3 grid gap-4">
            {earlier.map((offer) => (
              <li
                key={offer.id}
                data-earlier-offer={offer.version}
                className="grid gap-2"
              >
                <OfferHeading offer={offer} replaced ar={ar} t={t} />
                <OfferDetails offer={offer} ar={ar} t={t} />
              </li>
            ))}
          </ul>
        </details>
      )}
      <OfferDialog
        workspaceSlug={workspaceSlug}
        request={request}
        ar={ar}
        onClose={() => setRequest(null)}
      />
    </div>
  )
}

function OfferHeading({
  offer,
  replaced = false,
  ar,
  t
}: {
  offer: Offer
  replaced?: boolean
  ar: boolean
  t: OfferWords
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <p className="flex flex-wrap items-center gap-2">
        <strong>{t.version(offer.version.toLocaleString(ar ? 'ar-EG' : 'en'))}</strong>
        <Badge variant={replaced ? 'neutral' : offerTone[offer.state]}>
          {t.states[offer.state]}
        </Badge>
        {replaced && <span className="text-muted-foreground">{t.replaced}</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        {offer.createdBy && (
          <>
            {t.by} <bdi>{offer.createdBy}</bdi>
          </>
        )}
        {offer.decidedBy && (
          <>
            {' · '}
            {t.decidedBy} <bdi>{offer.decidedBy}</bdi>
          </>
        )}
      </p>
      {offer.changeNote && (
        <p className="text-xs">
          {t.changed} <bdi>{offer.changeNote}</bdi>
        </p>
      )}
      {offer.decisionNote && (
        <p className="text-xs">
          {t.decision} <bdi>{offer.decisionNote}</bdi>
        </p>
      )}
    </div>
  )
}

/** An administrator's two choices, on the application and in the approvals list. */
export function OfferDecision({
  workspaceSlug,
  offerId,
  name,
  t,
  onReturn
}: {
  workspaceSlug: string
  offerId: string
  /** The candidate, where several offers are listed together. */
  name?: string
  t: OfferWords
  onReturn: () => void
}) {
  const approve = useOfferSave(() =>
    decideOfferServerFn({
      data: { workspaceSlug, offerId, decision: 'approved', note: '' }
    })
  )
  const refused = approve.data && !approve.data.ok
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          aria-label={name && t.approveNamed(name)}
          disabled={approve.isPending || approve.data?.ok}
          onClick={() => approve.mutate(undefined)}
        >
          {t.approve}
        </Button>
        <Button
          type="button"
          variant="outline"
          aria-label={name && t.returnNamed(name)}
          disabled={approve.isPending || approve.data?.ok}
          onClick={onReturn}
        >
          {t.returnIt}
        </Button>
      </div>
      {(approve.isError || refused) && (
        <p role="alert" className="text-destructive">
          {refused ? t.stale : t.failed}
        </p>
      )}
    </>
  )
}
