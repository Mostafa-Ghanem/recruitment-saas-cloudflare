import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { requisitionField as field, type RequisitionWords } from './requisition-words'

export type RequisitionDraft = {
  requisitionId?: string
  revision?: number
  title: string
  department: string
  branch: string
  employmentType: string
  headcount: string
  budget: string
  currency: string
  ownerMemberId: string
  needsApproval: boolean
}

type TextKey = 'title' | 'department' | 'branch' | 'headcount' | 'budget'

export function RequisitionForm({
  draft,
  members,
  canDecide,
  busy,
  t,
  onChange,
  onSubmit
}: {
  draft: RequisitionDraft
  members: Array<{ id: string; name: string }>
  canDecide: boolean
  busy: boolean
  t: RequisitionWords
  onChange: (draft: RequisitionDraft | null) => void
  onSubmit: (draft: RequisitionDraft) => void
}) {
  function text(key: TextKey) {
    return {
      name: `requisition-${key}`,
      className: field,
      value: draft[key],
      onChange: (event: { target: { value: string } }) =>
        onChange({ ...draft, [key]: event.target.value })
    }
  }
  return (
    <form
      aria-label={t.add}
      className="grid gap-3 border-y border-border py-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(draft)
      }}
    >
      <Label className="block sm:col-span-2">
        <span className="mb-2 block text-sm">{t.jobTitle} *</span>
        <Input {...text('title')} required minLength={3} maxLength={150} />
      </Label>
      <Label className="block">
        <span className="mb-2 block text-sm">{t.department}</span>
        <Input {...text('department')} maxLength={100} />
      </Label>
      <Label className="block">
        <span className="mb-2 block text-sm">{t.branch}</span>
        <Input {...text('branch')} maxLength={100} />
      </Label>
      <Label className="block">
        <span className="mb-2 block text-sm">{t.type}</span>
        <select
          name="requisition-type"
          className={field}
          value={draft.employmentType}
          onChange={(e) => onChange({ ...draft, employmentType: e.target.value })}
        >
          {Object.entries(t.employment).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Label>
      <Label className="block">
        <span className="mb-2 block text-sm">{t.headcount} *</span>
        <Input {...text('headcount')} type="number" required min={1} max={1000} />
      </Label>
      <Label className="block">
        <span className="mb-2 block text-sm">{t.budget}</span>
        <Input {...text('budget')} type="number" min={0} step={1} />
      </Label>
      <Label className="block">
        <span className="mb-2 block text-sm">{t.currency}</span>
        <select
          name="requisition-currency"
          className={field}
          value={draft.currency}
          onChange={(e) => onChange({ ...draft, currency: e.target.value })}
        >
          <option value="EGP">EGP</option>
          <option value="SAR">SAR</option>
        </select>
      </Label>
      <Label className="block sm:col-span-2">
        <span className="mb-2 block text-sm">{t.owner}</span>
        <select
          name="requisition-owner"
          className={field}
          value={draft.ownerMemberId}
          onChange={(e) => onChange({ ...draft, ownerMemberId: e.target.value })}
        >
          <option value="">{t.noOwner}</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </Label>
      {canDecide && (
        <Label className="flex items-center gap-2 sm:col-span-2">
          <Checkbox
            checked={draft.needsApproval}
            onCheckedChange={(checked) =>
              onChange({ ...draft, needsApproval: checked })
            }
          />
          <span className="text-sm">{t.needsApproval}</span>
        </Label>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy}>
          {t.save}
        </Button>
        <Button type="button" variant="ghost" onClick={() => onChange(null)}>
          {t.cancel}
        </Button>
      </div>
    </form>
  )
}
