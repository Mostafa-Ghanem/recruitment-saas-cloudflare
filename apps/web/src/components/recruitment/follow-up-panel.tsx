import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  completeFollowUpServerFn,
  saveFollowUpServerFn,
  type FollowUpBoard,
  type FollowUpOutcome,
  type FollowUpResult,
  type OpenFollowUp
} from '@/lib/server/follow-ups'
import { FollowUpForm } from './follow-up-form'
import { followUpWords, formatDay, type FollowUpWords } from './follow-up-words'
import { requisitionField as field } from './requisition-words'
import { showsFollowUp, useFollowUp } from './use-follow-up'

const instants = {
  ar: new Intl.DateTimeFormat('ar-u-ca-gregory', { dateStyle: 'medium' }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium' })
}
const OUTCOMES = ['reached', 'no_answer', 'wrong_number', 'done'] as const

/**
 * The follow-up owed on one application, inside the candidate profile. An
 * assignee sees it only when the task is theirs, and can only close it.
 */
export function FollowUpPanel({
  workspaceSlug,
  actorId,
  applicationId,
  stage,
  ar
}: {
  workspaceSlug: string
  actorId: string
  applicationId: string
  stage: string
  ar: boolean
}) {
  const t = followUpWords[ar ? 'ar' : 'en']
  const titleId = useId()
  // The task as it was when editing began: a refetch meanwhile must not lend the
  // form a newer revision and let it overwrite a change the viewer never saw.
  const [editing, setEditing] = useState<FollowUpBoard | null>(null)
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const client = useQueryClient()
  const board = useFollowUp(workspaceSlug, actorId, applicationId)
  const action = useMutation({
    mutationFn: ({ run }: { run: () => Promise<FollowUpResult>; done: string }) =>
      run(),
    retry: false,
    onMutate: () => setMessage(null),
    onError: () => setMessage({ text: t.failed, failed: true }),
    onSuccess: (result, { done }) => {
      setEditing(null)
      setMessage(
        result.ok ? { text: done, failed: false } : { text: t.stale, failed: true }
      )
    },
    onSettled: () => client.invalidateQueries({ predicate: showsFollowUp })
  })
  const data = board.data
  // Nothing to plan or close: an assignee without a task gets no empty section.
  if (data && !data.canPlan && !data.open && !message) {
    return null
  }
  const target = { workspaceSlug, applicationId }
  return (
    <section
      aria-labelledby={titleId}
      data-follow-up-panel
      className="grid min-w-0 gap-3 rounded-xl border border-border p-3 sm:p-4"
    >
      <h3 id={titleId} className="text-base font-semibold">
        {t.title}
      </h3>
      {board.isPending && <output>{t.loading}</output>}
      {board.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          {t.loadFailed}
          <Button type="button" variant="outline" onClick={() => void board.refetch()}>
            {t.retry}
          </Button>
        </div>
      )}
      {editing && (
        <FollowUpForm
          board={editing}
          busy={action.isPending}
          t={t}
          onCancel={() => setEditing(null)}
          onSubmit={(draft) =>
            action.mutate({
              done: t.saved,
              run: () =>
                saveFollowUpServerFn({
                  data: {
                    ...target,
                    ...draft,
                    current: editing.open
                      ? { id: editing.open.id, revision: editing.open.revision }
                      : null
                  }
                })
            })
          }
        />
      )}
      {data && !editing && !data.open && data.canPlan && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">{t.none}</p>
          <Button type="button" variant="outline" onClick={() => setEditing(data)}>
            {t.plan}
          </Button>
        </div>
      )}
      {data?.open && !editing && (
        <OpenTask
          key={data.open.id}
          task={data.open}
          board={data}
          closedStage={stage === 'rejected' || stage === 'withdrawn'}
          busy={action.isPending}
          ar={ar}
          t={t}
          onEdit={() => setEditing(data)}
          onComplete={(task, outcome) =>
            action.mutate({
              done: t.completed,
              run: () =>
                completeFollowUpServerFn({
                  data: {
                    ...target,
                    followUpId: task.id,
                    revision: task.revision,
                    outcome
                  }
                })
            })
          }
        />
      )}
      <p
        role={message?.failed ? 'alert' : 'status'}
        className={cn(
          message ? 'text-sm' : 'sr-only',
          message?.failed ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        {message?.text}
      </p>
      {data && data.closed.length > 0 && (
        <div className="grid gap-2">
          <h4 className="font-medium">{t.history}</h4>
          <ul className="grid gap-1.5 border-s ps-3 text-xs">
            {data.closed.map((task) => (
              <li key={task.id} className="flex flex-wrap items-baseline gap-x-2">
                <bdi dir="auto" className="min-w-0 wrap-anywhere">
                  {task.nextAction}
                </bdi>
                <span className="text-muted-foreground">
                  {t.outcomes[task.outcome]}
                </span>
                <time
                  dateTime={task.completedAt}
                  className="ms-auto text-muted-foreground"
                >
                  {instants[ar ? 'ar' : 'en'].format(new Date(task.completedAt))}
                </time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function OpenTask({
  task,
  board,
  closedStage,
  busy,
  ar,
  t,
  onEdit,
  onComplete
}: {
  task: OpenFollowUp
  board: FollowUpBoard
  /** A rejected or withdrawn application raises no alert, as on Today. */
  closedStage: boolean
  busy: boolean
  ar: boolean
  t: FollowUpWords
  onEdit: () => void
  onComplete: (task: OpenFollowUp, outcome: FollowUpOutcome) => void
}) {
  const [outcome, setOutcome] = useState<FollowUpOutcome>('done')
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p dir="auto" className="min-w-0 font-medium wrap-anywhere">
          {task.nextAction}
        </p>
        {!closedStage && task.dueOn < board.today && (
          <Badge variant="destructive">{t.overdue}</Badge>
        )}
        {!closedStage && task.dueOn === board.today && (
          <Badge variant="warn">{t.today}</Badge>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t.due}: <time dateTime={task.dueOn}>{formatDay(task.dueOn, ar)}</time> ·{' '}
        {t.owner}: <bdi dir="auto">{task.ownerName ?? t.unassigned}</bdi>
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {board.canPlan && (
          <Label className="block min-w-0 flex-1">
            <span className="mb-2 block text-sm">{t.outcome}</span>
            <select
              name="follow-up-outcome"
              className={field}
              value={outcome}
              onChange={(event) =>
                setOutcome(
                  OUTCOMES.find((value) => value === event.target.value) ?? 'done'
                )
              }
            >
              {OUTCOMES.map((value) => (
                <option key={value} value={value}>
                  {t.outcomes[value]}
                </option>
              ))}
            </select>
          </Label>
        )}
        <Button
          type="button"
          className="min-h-11"
          disabled={busy}
          onClick={() => onComplete(task, outcome)}
        >
          {t.complete}
        </Button>
        {board.canPlan && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={onEdit}
          >
            {t.edit}
          </Button>
        )}
      </div>
    </div>
  )
}
