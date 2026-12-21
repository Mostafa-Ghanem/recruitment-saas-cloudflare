import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  loadJobWorkflowServerFn,
  setJobWorkflowServerFn,
  type SetWorkflowInput
} from '@/lib/server/workflows'
import {
  workflowKeys,
  workflowSteps,
  workflowTemplates,
  type WorkflowStep
} from '@/lib/workflow-templates'

const words = {
  ar: {
    title: 'مسار التوظيف',
    choose: 'اختر المسار',
    none: 'بدون مسار',
    hint: 'المراحل الثماني ثابتة، والمسار يضيف خطوات داخل كل مرحلة تظهر في ملف المرشح.',
    save: 'حفظ المسار',
    saved: 'حُفظ المسار للطلبات الجديدة.',
    stale: 'غيّر شخص آخر المسار قبلك. عُرض المسار الحالي، راجعه ثم أعد المحاولة.',
    failed: 'تعذر حفظ المسار.',
    loadFailed: 'تعذر تحميل المسار.',
    loading: 'جارٍ التحميل…',
    version: (n: string) => `الإصدار ${n}`,
    earlier: (n: string) => `طلبات مستمرة على إصدار سابق: ${n}`,
    keep: 'تغيير المسار يسري على الطلبات الجديدة. الطلبات الحالية تكمل على مسارها.'
  },
  en: {
    title: 'Hiring workflow',
    choose: 'Choose a workflow',
    none: 'No workflow',
    hint: 'The eight stages stay the same. A workflow adds steps inside each stage, shown in the candidate profile.',
    save: 'Save workflow',
    saved: 'Workflow saved for new applications.',
    stale:
      'Someone else changed the workflow first. The current one is shown; check it and try again.',
    failed: 'The workflow could not be saved.',
    loadFailed: 'The workflow could not be loaded.',
    loading: 'Loading…',
    version: (n: string) => `Version ${n}`,
    earlier: (n: string) => `Applications continuing on an earlier version: ${n}`,
    keep: 'A change applies to new applications. Current applications finish on the workflow they started with.'
  }
}

/** The workflow a job gives to new applications, and its steps by stage. */
export function JobWorkflow({
  workspaceSlug,
  actorId,
  jobId,
  ar,
  stageLabel
}: {
  workspaceSlug: string
  actorId: string
  jobId: string
  ar: boolean
  stageLabel: (stage: string) => string
}) {
  const lang = ar ? 'ar' : 'en'
  const t = words[lang]
  const [picked, setPicked] = useState<(typeof workflowKeys)[number] | null>(null)
  const client = useQueryClient()
  const queryKey = ['job-workflow', actorId, workspaceSlug, jobId]
  const query = useQuery({
    queryKey,
    retry: false,
    queryFn: () => loadJobWorkflowServerFn({ data: { workspaceSlug, jobId } })
  })
  const save = useMutation({
    mutationFn: (data: SetWorkflowInput) => setJobWorkflowServerFn({ data }),
    retry: false,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey })
      await client.invalidateQueries({ queryKey: ['application-workflow'] })
      setPicked(null)
    }
  })
  const current = query.data
  const shown = picked ?? current?.template ?? null
  // A saved workflow shows its own steps; a new choice previews the template's.
  const steps =
    shown !== null && shown !== current?.template
      ? workflowSteps(shown)
      : (current?.steps ?? [])
  const stages = new Map<string, Array<WorkflowStep>>()
  for (const step of steps) {
    stages.set(step.stage, [...(stages.get(step.stage) ?? []), step])
  }
  function number(value: number) {
    return value.toLocaleString(ar ? 'ar-EG' : 'en')
  }
  return (
    <section
      aria-labelledby="job-workflow-title"
      className="min-w-0 space-y-3 rounded-xl border border-border p-3"
    >
      <h3 id="job-workflow-title" className="font-semibold">
        {t.title}
      </h3>
      <p className="text-sm text-muted-foreground">{t.hint}</p>
      {query.isPending && <output className="text-sm">{t.loading}</output>}
      {query.isError && <p role="alert">{t.loadFailed}</p>}
      {current && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (picked) {
              save.mutate({
                workspaceSlug,
                jobId,
                template: picked,
                expectedVersion: current.version
              })
            }
          }}
        >
          <Label className="block min-w-0 flex-1">
            <span className="mb-1 block text-sm">{t.choose}</span>
            <select
              name="job-workflow"
              className="h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base text-foreground sm:text-sm"
              value={shown ?? ''}
              onChange={(event) => {
                save.reset()
                setPicked(
                  workflowKeys.find((key) => key === event.target.value) ?? null
                )
              }}
            >
              {current.template === null && <option value="">{t.none}</option>}
              {workflowKeys.map((key) => (
                <option key={key} value={key}>
                  {workflowTemplates[key][lang].name}
                </option>
              ))}
            </select>
          </Label>
          <Button
            type="submit"
            disabled={save.isPending || picked === null || picked === current.template}
          >
            {t.save}
          </Button>
        </form>
      )}
      {shown && <p className="text-sm">{workflowTemplates[shown][lang].use}</p>}
      {current && current.version > 0 && (
        <p className="text-xs text-muted-foreground">
          {t.version(number(current.version))}
          {current.onEarlier > 0 && ` · ${t.earlier(number(current.onEarlier))}`}
          {' · '}
          {t.keep}
        </p>
      )}
      <output className="block text-sm text-muted-foreground">
        {save.data?.ok === true && t.saved}
      </output>
      {(save.isError || save.data?.ok === false) && (
        <p role="alert" className="text-sm text-destructive">
          {save.isError ? t.failed : t.stale}
        </p>
      )}
      {stages.size > 0 && (
        <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[...stages].map(([stage, stageSteps]) => (
            <div key={stage} className="min-w-0 rounded-lg bg-muted/40 p-2">
              <dt className="font-medium">{stageLabel(stage)}</dt>
              {stageSteps.map((step) => (
                <dd key={step.key} className="text-muted-foreground wrap-anywhere">
                  {step[lang]}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
