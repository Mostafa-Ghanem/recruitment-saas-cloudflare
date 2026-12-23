import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  decideRequisitionServerFn,
  type JobTemplate,
  type Requisition,
  type RequisitionResult
} from '@/lib/server/requisitions'
import {
  employmentLabel,
  requisitionField as field,
  requisitionWords
} from './requisition-words'

export function RequisitionRow({
  row,
  workspaceSlug,
  templates,
  canDecide,
  busy,
  ar,
  onEdit,
  onDecide,
  onCreateJob,
  onOpenJob
}: {
  row: Requisition
  workspaceSlug: string
  templates: Array<JobTemplate>
  canDecide: boolean
  busy: boolean
  ar: boolean
  onEdit: () => void
  onDecide: (run: () => Promise<RequisitionResult>) => void
  onCreateJob: (templateId: string) => void
  onOpenJob: (jobId: string) => void
}) {
  const t = ar ? requisitionWords.ar : requisitionWords.en
  const [note, setNote] = useState<string | null>(null)
  const [templateId, setTemplateId] = useState('')
  const jobId = row.job_id
  const editable = !jobId && (row.status !== 'approved' || row.needs_approval === 0)
  const budget =
    row.budget === null
      ? ''
      : `${row.budget.toLocaleString(ar ? 'ar-EG' : 'en')} ${row.currency}`

  function decide(decision: 'approved' | 'returned', message: string) {
    onDecide(() =>
      decideRequisitionServerFn({
        data: {
          workspaceSlug,
          requisitionId: row.id,
          revision: row.revision,
          decision,
          note: message
        }
      })
    )
  }

  return (
    <li data-requisition={row.title} className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <bdi className="min-w-0 font-medium wrap-anywhere">{row.title}</bdi>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
          {t.status[row.status]}
        </span>
      </div>
      <p className="text-sm text-muted-foreground wrap-anywhere">
        {[
          row.department,
          row.branch,
          employmentLabel(t, row.employment_type),
          `${t.people}: ${row.headcount}`,
          budget,
          row.owner_name ?? t.noOwner
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {row.status === 'returned' && (
        <p className="text-sm wrap-anywhere">
          <strong>{t.returnedNote}:</strong> <bdi>{row.review_note}</bdi>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <Button type="button" variant="ghost" onClick={onEdit}>
            {t.edit}
          </Button>
        )}
        {canDecide && row.status === 'pending' && (
          <>
            <Button
              type="button"
              disabled={busy}
              onClick={() => decide('approved', '')}
            >
              {t.approve}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setNote('')}>
              {t.giveBack}
            </Button>
          </>
        )}
        {row.status === 'approved' && !jobId && (
          <>
            <Label className="flex items-center gap-2 text-sm">
              {t.template}
              <select
                name="requisition-template"
                className={field}
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                <option value="">{t.noTemplate}</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </Label>
            <Button
              type="button"
              disabled={busy}
              onClick={() => onCreateJob(templateId)}
            >
              {t.createJob}
            </Button>
          </>
        )}
        {jobId && (
          <Button type="button" variant="ghost" onClick={() => onOpenJob(jobId)}>
            {t.openJob}
          </Button>
        )}
      </div>
      {note !== null && row.status === 'pending' && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            decide('returned', note)
          }}
        >
          <Label className="block min-w-0 flex-1">
            <span className="mb-2 block text-sm">{t.note}</span>
            <Input
              name="requisition-note"
              required
              maxLength={500}
              className={field}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Label>
          <Button type="submit" disabled={busy}>
            {t.send}
          </Button>
        </form>
      )}
    </li>
  )
}
