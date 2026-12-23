import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { type StageAction } from '@/lib/server/recruitment'
import { StageActionDialog } from './stage-action-dialog'
import { asksForAction, type StageRequest } from './stage-action-words'

/**
 * `conflict`: someone else moved it first. `busy`: an interviewer is taken then.
 * `failed`: nothing was saved.
 */
export type MoveOutcome = 'moved' | 'conflict' | 'busy' | 'failed'

/**
 * The one way to move an application, whichever control asked. A stage with an
 * action opens its dialog first and moves only when that is saved; any other
 * stage moves at once. `move` runs the server call and reports the outcome.
 */
export function useStageMove<Item>({
  workspaceSlug,
  ar,
  describe,
  move
}: {
  workspaceSlug: string
  ar: boolean
  describe: (item: Item) => Omit<StageRequest, 'stage'>
  move: (item: Item, to: string, action?: StageAction) => Promise<MoveOutcome>
}) {
  const client = useQueryClient()
  const [asking, setAsking] = useState<{
    item: Item
    stage: StageRequest['stage']
  } | null>(null)
  function requestMove(item: Item, to: string) {
    if (asksForAction(to)) {
      setAsking({ item, stage: to })
    } else {
      void move(item, to)
    }
  }
  const dialog = (
    <StageActionDialog
      workspaceSlug={workspaceSlug}
      ar={ar}
      request={asking && { ...describe(asking.item), stage: asking.stage }}
      onSave={async (action) => {
        if (!asking) {
          return 'closed'
        }
        const outcome = await move(asking.item, asking.stage, action)
        if (outcome === 'moved') {
          // A referral saved with the move joins the approvals list.
          void client.invalidateQueries({ queryKey: ['pending-hires'] })
          // A postponed action opens or advances the follow-up.
          void client.invalidateQueries({ queryKey: ['follow-up'] })
          void client.invalidateQueries({ queryKey: ['recruitment-today'] })
          void client.invalidateQueries({ queryKey: ['interviews'] })
          void client.invalidateQueries({ queryKey: ['offers'] })
          void client.invalidateQueries({ queryKey: ['pending-offers'] })
        }
        return outcome === 'busy' || outcome === 'failed' ? outcome : 'closed'
      }}
      onClose={() => setAsking(null)}
    />
  )
  return { requestMove, dialog }
}
