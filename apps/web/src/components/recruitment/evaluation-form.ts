import { type CriterionScore, type Evaluation } from '@/lib/server/evaluations'

function text(fields: FormData, key: string) {
  const value = fields.get(key)
  return value instanceof File ? '' : (value ?? '')
}

/** Reads what `EvaluationFields` shows for the same criteria. */
export function readEvaluation(
  fields: FormData,
  labels: ReadonlyArray<string>
): Evaluation {
  return {
    score: labels.length ? 0 : Number(fields.get('score')),
    criteria: labels.map((label, index) => ({
      label,
      score: Number(fields.get(`criterion-${index}`))
    })),
    details: text(fields, 'details').trim()
  }
}

/** "Communication 4/5 · Skills 3/5", in the order they were scored. */
export function criteriaLine(criteria: ReadonlyArray<CriterionScore>) {
  return criteria.map(({ label, score }) => `${label} ${score}/5`).join(' · ')
}
