import { useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  createJobFromRequisitionServerFn,
  deleteJobTemplateServerFn,
  loadRequisitionsServerFn,
  saveRequisitionServerFn,
  type Requisition,
  type RequisitionBoard,
  type RequisitionResult
} from '@/lib/server/requisitions'
import { causeMessage } from '@/lib/cause-message'
import { RequisitionForm, type RequisitionDraft } from './requisition-form'
import { RequisitionRow } from './requisition-row'
import { requisitionWords } from './requisition-words'
import { useMarketSettings } from './use-market'

const blank: RequisitionDraft = {
  title: '',
  department: '',
  branch: '',
  employmentType: 'full_time',
  headcount: '1',
  budget: '',
  currency: 'EGP',
  ownerMemberId: '',
  needsApproval: true
}

function draftOf(row: Requisition): RequisitionDraft {
  return {
    requisitionId: row.id,
    revision: row.revision,
    title: row.title,
    department: row.department,
    branch: row.branch,
    employmentType: row.employment_type,
    headcount: String(row.headcount),
    budget: row.budget === null ? '' : String(row.budget),
    currency: row.currency,
    ownerMemberId: row.owner_member_id ?? '',
    needsApproval: row.needs_approval === 1
  }
}

export function Requisitions({
  workspaceSlug,
  actorId,
  ar,
  onJobCreated,
  onOpenJob
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
  onJobCreated: (jobId: string) => Promise<void> | void
  onOpenJob: (jobId: string) => void
}) {
  const t = ar ? requisitionWords.ar : requisitionWords.en
  const id = useId()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [draft, setDraft] = useState<RequisitionDraft | null>(null)
  const [message, setMessage] = useState('')
  const client = useQueryClient()
  const market = useMarketSettings(workspaceSlug).data
  const key = ['requisitions', actorId, workspaceSlug]
  const board = useQuery<RequisitionBoard>({
    queryKey: [...key, page],
    enabled: open,
    retry: false,
    queryFn: () => loadRequisitionsServerFn({ data: { workspaceSlug, page } })
  })
  const action = useMutation({
    mutationFn: (run: () => Promise<RequisitionResult>) => run(),
    retry: false,
    onMutate: () => setMessage(''),
    onError: () => setMessage(t.failed),
    onSuccess: (result) => {
      if (result.ok) {
        setDraft(null)
      } else {
        setMessage(t.stale)
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: key })
  })
  const create = useMutation({
    mutationFn: ({ row, templateId }: { row: Requisition; templateId: string }) => {
      // An empty selection is left out: the input rejects an empty template id.
      const request = { workspaceSlug, requisitionId: row.id }
      return createJobFromRequisitionServerFn({
        data: templateId ? { ...request, templateId } : request
      })
    },
    retry: false,
    onMutate: () => setMessage(''),
    onError: (error) => setMessage(causeMessage(error, t.failed)),
    onSuccess: async (job) => {
      await client.invalidateQueries({ queryKey: key })
      await onJobCreated(job.id)
    }
  })
  const busy = action.isPending || create.isPending
  const data = board.data
  const canDecide = data?.canDecide ?? false

  function submit(current: RequisitionDraft) {
    const fields = {
      workspaceSlug,
      title: current.title,
      department: current.department,
      branch: current.branch,
      employmentType: current.employmentType,
      headcount: Number(current.headcount),
      budget: current.budget === '' ? null : Number(current.budget),
      currency: current.currency,
      ownerMemberId: current.ownerMemberId || null,
      needsApproval: canDecide ? current.needsApproval : true
    }
    const request = current.requisitionId
      ? {
          ...fields,
          requisitionId: current.requisitionId,
          revision: current.revision ?? 0
        }
      : fields
    action.mutate(() => saveRequisitionServerFn({ data: request }))
  }

  return (
    <section
      id="ats-requisitions"
      className="rounded-2xl border border-border bg-card p-5"
      dir={ar ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{t.title}</h2>
        <Button
          type="button"
          aria-controls={id}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? t.close : t.open}
        </Button>
      </div>
      <div hidden={!open} id={id} className="mt-4 space-y-4">
        <p className="text-sm text-muted-foreground">{t.hint}</p>
        {message && (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        )}
        {board.isError && <p role="alert">{t.loadFailed}</p>}
        {board.isPending && <output>{t.loading}</output>}
        {data && !draft && (
          <Button
            type="button"
            onClick={() =>
              setDraft({
                ...blank,
                currency: market?.markets[market.home].currency ?? blank.currency
              })
            }
          >
            {t.add}
          </Button>
        )}
        {data && draft && (
          <RequisitionForm
            draft={draft}
            members={data.members}
            canDecide={canDecide}
            busy={busy}
            t={t}
            onChange={setDraft}
            onSubmit={submit}
          />
        )}
        {data && data.rows.length === 0 && <p className="text-sm">{t.empty}</p>}
        {data && data.rows.length > 0 && (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {data.rows.map((row) => (
              <RequisitionRow
                key={row.id}
                row={row}
                workspaceSlug={workspaceSlug}
                templates={data.templates}
                canDecide={canDecide}
                busy={busy}
                ar={ar}
                onEdit={() => setDraft(draftOf(row))}
                onDecide={(run) => action.mutate(run)}
                onCreateJob={(templateId) => create.mutate({ row, templateId })}
                onOpenJob={onOpenJob}
              />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {page > 0 && (
            <Button type="button" onClick={() => setPage(page - 1)}>
              {t.previous}
            </Button>
          )}
          {data?.more && (
            <Button type="button" onClick={() => setPage(page + 1)}>
              {t.next}
            </Button>
          )}
        </div>
        {data && (
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t.templates}</h3>
            {data.templates.length === 0 && (
              <p className="text-sm text-muted-foreground">{t.templatesEmpty}</p>
            )}
            <ul className="space-y-1">
              {data.templates.map((template) => (
                <li
                  key={template.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <bdi className="min-w-0 wrap-anywhere">{template.name}</bdi>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    aria-label={`${t.remove} ${template.name}`}
                    onClick={() =>
                      action.mutate(async () => {
                        await deleteJobTemplateServerFn({
                          data: { workspaceSlug, templateId: template.id }
                        })
                        return { ok: true }
                      })
                    }
                  >
                    {t.remove}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
