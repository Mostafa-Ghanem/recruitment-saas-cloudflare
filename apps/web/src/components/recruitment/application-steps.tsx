import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  loadApplicationWorkflowServerFn,
  setWorkflowStepServerFn
} from '@/lib/server/workflows'
import { workflowTemplates } from '@/lib/workflow-templates'

const words = {
  ar: {
    title: 'خطوات المرحلة',
    from: (name: string, version: string) => `مسار «${name}»، الإصدار ${version}`,
    failed: 'تعذر حفظ الخطوة. لم يتغير شيء.',
    loadFailed: 'تعذر تحميل خطوات المسار.'
  },
  en: {
    title: 'Steps in this stage',
    from: (name: string, version: string) => `${name} workflow, version ${version}`,
    failed: 'The step could not be saved. Nothing changed.',
    loadFailed: 'The workflow steps could not be loaded.'
  }
}

/**
 * The current stage's steps from the workflow version this application started
 * with. Recruiters and administrators only; the server refuses anyone else.
 */
export function ApplicationSteps({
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
  const lang = ar ? 'ar' : 'en'
  const t = words[lang]
  const client = useQueryClient()
  const queryKey = ['application-workflow', actorId, workspaceSlug, applicationId]
  const query = useQuery({
    queryKey,
    retry: false,
    queryFn: () =>
      loadApplicationWorkflowServerFn({ data: { workspaceSlug, applicationId } })
  })
  const save = useMutation({
    mutationFn: (step: { stepKey: string; done: boolean }) =>
      setWorkflowStepServerFn({ data: { workspaceSlug, applicationId, ...step } }),
    retry: false,
    onSettled: () => client.invalidateQueries({ queryKey })
  })
  if (query.isError) {
    return (
      <p role="alert" className="text-sm">
        {t.loadFailed}
      </p>
    )
  }
  const workflow = query.data
  const steps = workflow?.steps.filter((step) => step.stage === stage) ?? []
  const done = new Set(workflow?.done)
  if (!workflow || steps.length === 0) {
    return null
  }
  return (
    <section
      aria-labelledby="profile-steps"
      className="grid gap-2 rounded-xl border border-border p-3 sm:p-4"
    >
      <h3 id="profile-steps" className="text-base font-semibold">
        {t.title}
      </h3>
      <p className="text-xs text-muted-foreground">
        {t.from(
          workflowTemplates[workflow.template][lang].name,
          workflow.version.toLocaleString(ar ? 'ar-EG' : 'en')
        )}
      </p>
      <ul className="grid gap-1">
        {steps.map((step) => {
          const pending = save.isPending && save.variables.stepKey === step.key
          return (
            <li key={step.key}>
              <Label className="flex min-h-11 min-w-0 items-center gap-3 font-normal">
                <Checkbox
                  checked={pending ? save.variables.done : done.has(step.key)}
                  // Not disabled while saving: that would drop keyboard focus.
                  onCheckedChange={(checked) => {
                    if (!save.isPending) {
                      save.mutate({ stepKey: step.key, done: checked })
                    }
                  }}
                />
                <span className="min-w-0 wrap-anywhere">{step[lang]}</span>
              </Label>
            </li>
          )
        })}
      </ul>
      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t.failed}
        </p>
      )}
    </section>
  )
}
