import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  addTestServerFn,
  loadTestsServerFn,
  removeTestServerFn
} from '@/lib/server/evaluations'

const words = {
  ar: {
    title: 'الاختبارات',
    none: 'لا توجد نتائج اختبارات.',
    name: 'اسم الاختبار',
    score: 'النتيجة',
    max: 'الدرجة العظمى',
    add: 'إضافة نتيجة',
    remove: (name: string) => `حذف نتيجة ${name}`,
    invalid: 'النتيجة لا تتجاوز الدرجة العظمى.',
    failed: 'تعذر حفظ النتيجة.',
    loadFailed: 'تعذر تحميل نتائج الاختبارات.',
    of: 'من'
  },
  en: {
    title: 'Tests',
    none: 'No test results.',
    name: 'Test name',
    score: 'Result',
    max: 'Maximum',
    add: 'Add result',
    remove: (name: string) => `Remove the ${name} result`,
    invalid: 'The result cannot be above the maximum.',
    failed: 'The result could not be saved.',
    loadFailed: 'Could not load the test results.',
    of: 'of'
  }
}

/** Named tests with a result out of a maximum, entered by a recruiter. */
export function TestResults({
  workspaceSlug,
  actorId,
  applicationId,
  ar
}: {
  workspaceSlug: string
  actorId: string
  applicationId: string
  ar: boolean
}) {
  const t = words[ar ? 'ar' : 'en']
  const client = useQueryClient()
  const queryKey = ['test-results', actorId, workspaceSlug, applicationId]
  const query = useQuery({
    queryKey,
    retry: false,
    queryFn: () => loadTestsServerFn({ data: { workspaceSlug, applicationId } })
  })
  function reload() {
    return client.invalidateQueries({ queryKey })
  }
  const add = useMutation({
    mutationFn: (test: { name: string; score: number; maxScore: number }) =>
      addTestServerFn({ data: { workspaceSlug, applicationId, ...test } }),
    retry: false,
    onSuccess: reload
  })
  const remove = useMutation({
    mutationFn: (testId: string) =>
      removeTestServerFn({ data: { workspaceSlug, testId } }),
    retry: false,
    onSuccess: reload
  })
  function number(value: number) {
    return value.toLocaleString(ar ? 'ar-EG' : 'en')
  }
  return (
    <div data-tests className="grid min-w-0 gap-2">
      <h4 className="font-medium">{t.title}</h4>
      {query.isError && <p role="alert">{t.loadFailed}</p>}
      {query.data?.length === 0 && <p className="text-muted-foreground">{t.none}</p>}
      {query.data && query.data.length > 0 && (
        <ul className="grid gap-1">
          {query.data.map((test) => (
            <li key={test.id} className="flex min-w-0 flex-wrap items-center gap-2">
              <bdi className="min-w-0 wrap-anywhere">{test.name}</bdi>
              <span className="font-medium tabular-nums">
                {number(test.score)} {t.of} {number(test.maxScore)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="ms-auto"
                aria-label={t.remove(test.name)}
                disabled={remove.isPending}
                onClick={() => remove.mutate(test.id)}
              >
                {ar ? 'حذف' : 'Remove'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_6rem_6rem_auto]"
        onSubmit={(event) => {
          event.preventDefault()
          const form = event.currentTarget
          const fields = new FormData(form)
          const name = fields.get('test-name')
          add.mutate(
            {
              name: name instanceof File ? '' : (name ?? ''),
              score: Number(fields.get('test-score')),
              maxScore: Number(fields.get('test-max'))
            },
            { onSuccess: () => form.reset() }
          )
        }}
        onChange={(event) => {
          const { elements } = event.currentTarget
          const score = elements.namedItem('test-score')
          const max = elements.namedItem('test-max')
          if (score instanceof HTMLInputElement && max instanceof HTMLInputElement) {
            score.setCustomValidity(
              max.value && Number(score.value) > Number(max.value) ? t.invalid : ''
            )
          }
        }}
      >
        <Label className="col-span-2 grid gap-1.5 sm:col-span-1">
          <span>{t.name}</span>
          <Input name="test-name" required maxLength={120} dir="auto" />
        </Label>
        <Label className="grid gap-1.5">
          <span>{t.score}</span>
          <Input name="test-score" type="number" min={0} step="any" required />
        </Label>
        <Label className="grid gap-1.5">
          <span>{t.max}</span>
          <Input
            name="test-max"
            type="number"
            min={0.01}
            max={10_000}
            step="any"
            required
            defaultValue={100}
          />
        </Label>
        <Button
          type="submit"
          variant="outline"
          className="col-span-2 sm:col-span-1"
          disabled={add.isPending}
        >
          {t.add}
        </Button>
      </form>
      {(add.isError || remove.isError) && <p role="alert">{t.failed}</p>}
    </div>
  )
}
