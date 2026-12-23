import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { loadCriteriaServerFn, saveCriteriaServerFn } from '@/lib/server/evaluations'

const words = {
  ar: {
    title: 'معايير التقييم',
    hint: 'يقيّم كل محاور المرشح على هذه المعايير من ١ إلى ٥. بدون معايير تُسجل درجة واحدة إجمالية.',
    field: 'معيار في كل سطر (١٠ بحد أقصى)',
    keep: 'التغيير يسري على التقييمات الجديدة. التقييمات السابقة تبقى بنصها ودرجاتها.',
    save: 'حفظ المعايير',
    saved: 'حُفظت المعايير.',
    stale: 'غيّر شخص آخر المعايير قبلك. عُرضت المعايير الحالية، راجعها ثم أعد المحاولة.',
    failed: 'تعذر حفظ المعايير.',
    loadFailed: 'تعذر تحميل المعايير.',
    loading: 'جارٍ التحميل…'
  },
  en: {
    title: 'Evaluation criteria',
    hint: 'Each interviewer scores the candidate on these from 1 to 5. Without criteria, one overall score is recorded.',
    field: 'One criterion per line (10 at most)',
    keep: 'A change applies to new evaluations. Earlier evaluations keep their wording and scores.',
    save: 'Save criteria',
    saved: 'Criteria saved.',
    stale:
      'Someone else changed the criteria first. The current ones are shown; check them and try again.',
    failed: 'The criteria could not be saved.',
    loadFailed: 'The criteria could not be loaded.',
    loading: 'Loading…'
  }
}

/** What a job's evaluations are scored on. */
export function JobCriteria({
  workspaceSlug,
  actorId,
  jobId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  jobId: string
  ar: boolean
}) {
  const t = words[ar ? 'ar' : 'en']
  const titleId = useId()
  const client = useQueryClient()
  const queryKey = ['job-criteria', actorId, workspaceSlug, jobId]
  const query = useQuery({
    queryKey,
    retry: false,
    queryFn: () => loadCriteriaServerFn({ data: { workspaceSlug, about: { jobId } } })
  })
  const save = useMutation({
    mutationFn: ({ text, revision }: { text: string; revision: number }) =>
      saveCriteriaServerFn({
        data: { workspaceSlug, jobId, labels: text.split('\n'), revision }
      }),
    retry: false,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey })
      await client.invalidateQueries({ queryKey: ['application-criteria'] })
    }
  })
  const current = query.data
  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 space-y-3 rounded-xl border border-border p-3"
    >
      <h3 id={titleId} className="font-semibold">
        {t.title}
      </h3>
      <p className="text-sm text-muted-foreground">{t.hint}</p>
      {query.isPending && <output className="text-sm">{t.loading}</output>}
      {query.isError && <p role="alert">{t.loadFailed}</p>}
      {current && (
        <form
          // A newer revision replaces the text, so it is never saved over unseen.
          key={current.revision}
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const text = new FormData(event.currentTarget).get('criteria')
            save.mutate({
              text: text instanceof File ? '' : (text ?? ''),
              revision: current.revision
            })
          }}
        >
          <Label className="grid gap-1.5">
            <span>{t.field}</span>
            <Textarea
              name="criteria"
              dir="auto"
              rows={4}
              maxLength={810}
              defaultValue={current.labels.join('\n')}
            />
          </Label>
          <p className="text-xs text-muted-foreground">{t.keep}</p>
          <Button
            type="submit"
            className="justify-self-start"
            disabled={save.isPending}
          >
            {t.save}
          </Button>
        </form>
      )}
      <p
        role={save.isError || save.data?.ok === false ? 'alert' : 'status'}
        className="text-sm"
      >
        {save.isError && t.failed}
        {save.data && (save.data.ok ? t.saved : t.stale)}
      </p>
    </section>
  )
}
