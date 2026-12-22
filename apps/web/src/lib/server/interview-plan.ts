import { Schema } from 'effect'

// Imported only by server-function files, whose schemas leave the client build:
// an exported schema in one of them would stay in the browser bundle.

/** The slot itself, whoever is in it. */
export const InterviewPlan = Schema.Struct({
  /** A UTC instant. */
  startsAt: Schema.String,
  minutes: Schema.Number,
  /** Where the time was agreed, for showing it to people in another zone. */
  timeZone: Schema.NonEmptyString,
  mode: Schema.Literals(['in_person', 'phone', 'video']),
  /** Place, link or notes. */
  details: Schema.String,
  /** Workspace member ids; empty when nobody is named yet. */
  interviewerIds: Schema.Array(Schema.NonEmptyString)
})
export type InterviewPlan = typeof InterviewPlan.Type
