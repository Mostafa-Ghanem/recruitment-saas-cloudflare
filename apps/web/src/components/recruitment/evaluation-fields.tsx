import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const SCORES = [1, 2, 3, 4, 5]
const control =
  'h-11 min-w-20 rounded-md border border-input bg-field px-3 text-base sm:text-sm'

/** One score per criterion of the job, or one overall score when it has none. */
export function EvaluationFields({
  labels,
  ar
}: {
  labels: ReadonlyArray<string>
  ar: boolean
}) {
  const rows = labels.length
    ? labels.map((label, index) => ({ name: `criterion-${index}`, label }))
    : [{ name: 'score', label: ar ? 'الدرجة من ٥' : 'Rating out of 5' }]
  return (
    <>
      {labels.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {ar
            ? 'قيّم كل معيار من ١ إلى ٥. الدرجة الإجمالية متوسطها.'
            : 'Score each criterion from 1 to 5. The overall score is their average.'}
        </p>
      )}
      <div className="grid gap-2">
        {rows.map((row) => (
          <Label
            key={row.name}
            className="flex min-w-0 flex-wrap items-center justify-between gap-2"
          >
            <bdi className="min-w-0 wrap-anywhere">{row.label}</bdi>
            <select className={control} name={row.name} defaultValue="" required>
              <option value="">—</option>
              {SCORES.map((score) => (
                <option key={score} value={score}>
                  {score}
                </option>
              ))}
            </select>
          </Label>
        ))}
      </div>
      <Textarea
        aria-label={ar ? 'التقييم' : 'Feedback'}
        placeholder={ar ? 'ملاحظة إجمالية' : 'Overall note'}
        name="details"
        dir="auto"
        maxLength={2000}
        required
      />
    </>
  )
}
