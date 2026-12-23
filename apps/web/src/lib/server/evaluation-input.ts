import { Schema } from 'effect'

// Imported only by server-function files; see interview-plan.ts.

/** What an evaluator entered. `score` counts only for a job without criteria. */
export const evaluationInput = {
  score: Schema.Number,
  criteria: Schema.Array(Schema.Struct({ label: Schema.String, score: Schema.Number })),
  details: Schema.String
}
