import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { type FollowUpBoard } from '@/lib/server/follow-ups'
import { requisitionField as field } from './requisition-words'
import { type FollowUpWords } from './follow-up-words'

export type FollowUpDraft = {
  nextAction: string
  dueOn: string
  ownerMemberId: string | null
}

export function FollowUpForm({
  board,
  busy,
  t,
  onSubmit,
  onCancel
}: {
  board: FollowUpBoard
  busy: boolean
  t: FollowUpWords
  onSubmit: (draft: FollowUpDraft) => void
  onCancel: () => void
}) {
  const { open, owners } = board
  const [nextAction, setNextAction] = useState(open?.nextAction ?? '')
  const [dueOn, setDueOn] = useState(open?.dueOn ?? board.today)
  const [owner, setOwner] = useState(() => {
    const current = open?.ownerMemberId ?? ''
    // Someone who lost access cannot be kept as the owner.
    return owners.some(({ id }) => id === current) ? current : ''
  })
  return (
    <form
      aria-label={t.title}
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({ nextAction, dueOn, ownerMemberId: owner || null })
      }}
    >
      <Label className="block sm:col-span-2">
        <span className="mb-2 block text-sm">{t.action} *</span>
        <Input
          name="follow-up-action"
          className={field}
          value={nextAction}
          onChange={(event) => setNextAction(event.target.value)}
          required
          minLength={2}
          maxLength={200}
          dir="auto"
        />
      </Label>
      <Label className="block min-w-0">
        <span className="mb-2 block text-sm">{t.due} *</span>
        <Input
          name="follow-up-due"
          type="date"
          className={field}
          value={dueOn}
          onChange={(event) => setDueOn(event.target.value)}
          required
          min="2020-01-01"
          max="2100-12-31"
        />
      </Label>
      <Label className="block min-w-0">
        <span className="mb-2 block text-sm">{t.owner}</span>
        <select
          name="follow-up-owner"
          className={field}
          value={owner}
          onChange={(event) => setOwner(event.target.value)}
        >
          <option value="">{t.unassigned}</option>
          {owners.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </Label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {t.save}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </form>
  )
}
