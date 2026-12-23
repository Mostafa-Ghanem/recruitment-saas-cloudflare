import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { loadPendingOffersServerFn } from '@/lib/server/offers'
import { OfferDetails } from './offer-details'
import { OfferDialog, type OfferRequest } from './offer-dialog'
import { OfferDecision } from './offer-section'
import { offerWords } from './offer-words'

/** Offers an administrator has to approve before any link can be created. */
export function OfferApprovals({
  workspaceSlug,
  ar
}: {
  workspaceSlug: string
  ar: boolean
}) {
  const t = offerWords[ar ? 'ar' : 'en']
  const [request, setRequest] = useState<OfferRequest | null>(null)
  const query = useQuery({
    queryKey: ['pending-offers', workspaceSlug],
    retry: false,
    gcTime: 0,
    queryFn: () => loadPendingOffersServerFn({ data: { workspaceSlug } })
  })
  return (
    <>
      {query.isError && <p role="alert">{t.approvalsFailed}</p>}
      {query.data && query.data.length > 0 && (
        <section
          data-pending-offers
          aria-label={t.approvals}
          className="grid min-w-0 gap-3"
        >
          <h3 className="font-semibold">{t.approvals}</h3>
          {query.data.map((offer) => (
            <article
              key={offer.id}
              className="grid min-w-0 gap-3 rounded-xl border border-border p-3 text-sm wrap-anywhere"
            >
              <div className="grid gap-0.5">
                <h4 className="font-semibold">
                  <bdi>{offer.name}</bdi>
                </h4>
                <p className="text-muted-foreground">
                  <bdi>{offer.jobTitle}</bdi> ·{' '}
                  {t.version(offer.version.toLocaleString(ar ? 'ar-EG' : 'en'))}
                </p>
                {offer.changeNote && (
                  <p>
                    {t.changed} <bdi>{offer.changeNote}</bdi>
                  </p>
                )}
              </div>
              <OfferDetails offer={offer} ar={ar} t={t} />
              {offer.conditions.length > 0 && (
                <div className="grid gap-1">
                  <h5 className="font-medium">{t.conditions}</h5>
                  <ul className="list-disc ps-5">
                    {offer.conditions.map((condition) => (
                      <li key={condition.id}>
                        <bdi>{condition.label}</bdi>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <OfferDecision
                workspaceSlug={workspaceSlug}
                offerId={offer.id}
                name={offer.name}
                t={t}
                onReturn={() => setRequest({ kind: 'return', offerId: offer.id })}
              />
            </article>
          ))}
        </section>
      )}
      <OfferDialog
        workspaceSlug={workspaceSlug}
        request={request}
        ar={ar}
        onClose={() => setRequest(null)}
      />
    </>
  )
}
