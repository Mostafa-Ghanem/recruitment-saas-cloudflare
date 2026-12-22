import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  setConditionServerFn,
  type ConditionState,
  type OfferCondition
} from '@/lib/server/offers'
import { type OfferWords } from './offer-words'
import { useOfferSave } from './use-offers'

const tone = { open: 'warn', met: 'ok', waived: 'neutral' } as const

/** What must happen before joining. Followed up once the offer is accepted. */
export function OfferConditions({
  workspaceSlug,
  conditions,
  tracked,
  canWaive,
  t
}: {
  workspaceSlug: string
  conditions: ReadonlyArray<OfferCondition>
  /** Before an answer the conditions are only part of the terms. */
  tracked: boolean
  canWaive: boolean
  t: OfferWords
}) {
  const save = useOfferSave(
    ({ condition, state }: { condition: OfferCondition; state: ConditionState }) =>
      setConditionServerFn({
        data: {
          workspaceSlug,
          conditionId: condition.id,
          expected: condition.state,
          state
        }
      })
  )
  if (!conditions.length) {
    return null
  }
  function action(condition: OfferCondition, state: ConditionState, label: string) {
    return (
      <Button
        type="button"
        size="xs"
        variant={state === 'met' ? 'outline' : 'ghost'}
        aria-label={t.conditionAction(label, condition.label)}
        disabled={save.isPending}
        onClick={() => save.mutate({ condition, state })}
      >
        {label}
      </Button>
    )
  }
  const refused = save.data && !save.data.ok
  return (
    <div data-conditions className="grid min-w-0 gap-1.5">
      <h5 className="font-medium">{t.conditions}</h5>
      <ul className="grid gap-1.5">
        {conditions.map((condition) => (
          <li
            key={condition.id}
            className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
          >
            <bdi className="min-w-0 wrap-anywhere">{condition.label}</bdi>
            {tracked && (
              <>
                <Badge variant={tone[condition.state]}>
                  {t.conditionStates[condition.state]}
                </Badge>
                <span className="ms-auto flex flex-wrap gap-1">
                  {condition.state === 'open' && action(condition, 'met', t.markMet)}
                  {condition.state === 'open' &&
                    canWaive &&
                    action(condition, 'waived', t.waive)}
                  {(condition.state === 'met' ||
                    (condition.state === 'waived' && canWaive)) &&
                    action(condition, 'open', t.markOpen)}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {tracked && conditions.some((condition) => condition.state === 'open') && (
        <p className="text-xs text-muted-foreground">{t.conditionsLeft}</p>
      )}
      {(save.isError || refused) && (
        <p role="alert" className="text-destructive">
          {refused ? t.stale : t.failed}
        </p>
      )}
    </div>
  )
}
