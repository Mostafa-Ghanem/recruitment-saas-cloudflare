import { Schema } from 'effect'

// Imported only by server-function files, whose schemas leave the client build:
// an exported schema in one of them would stay in the browser bundle.

export const ReportFilters = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  timeZone: Schema.NonEmptyString,
  /** First and last calendar day in the viewer's time zone. */
  from: Schema.String,
  to: Schema.String,
  /** Empty for every job. */
  jobId: Schema.String,
  /** A normalised utm_source, '' for no source, or null for every source. */
  source: Schema.NullOr(Schema.String)
})
export type ReportFilters = typeof ReportFilters.Type
