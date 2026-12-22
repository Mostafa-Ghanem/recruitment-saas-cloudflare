/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { type Evaluation } from './evaluations'

export const MAX_CRITERIA = 10

/**
 * True while the application's job is still scored on exactly the criteria the
 * evaluator saw. Expects `a` to be the application; binds the labels as JSON.
 */
export const sameCriteriaSql = `coalesce((SELECT c.labels FROM recruitment_job_criteria c
  WHERE c.workspace_id=a.workspace_id AND c.job_id=a.job_id),'[]')=?`

function valid(score: number) {
  return Number.isInteger(score) && score >= 1 && score <= 5
}

/**
 * Checks an evaluation and gives its columns. With criteria, each needs its own
 * score and the overall one is their rounded mean; without them it is entered.
 */
export function checkedEvaluation(input: Evaluation) {
  const details = input.details.trim()
  if (!details || details.length > 2000) {
    throw new Error('Invalid review: write an overall note')
  }
  const { criteria } = input
  const scores = criteria.map((criterion) => criterion.score)
  if (criteria.length > MAX_CRITERIA || !scores.every(valid)) {
    throw new Error('Invalid score for a criterion')
  }
  const score = scores.length
    ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length)
    : input.score
  if (!valid(score)) {
    throw new Error('Invalid interview score')
  }
  return {
    details,
    score,
    /** Null for an evaluation without criteria. */
    criteria: scores.length ? JSON.stringify(criteria) : null,
    labels: JSON.stringify(criteria.map((criterion) => criterion.label))
  }
}
