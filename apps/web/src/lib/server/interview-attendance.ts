import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

const Attended = Schema.NullOr(Schema.Boolean)
const AttendanceInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  /** One candidate of the interview; each has their own record. */
  applicationId: Schema.NonEmptyString,
  interviewId: Schema.NonEmptyString,
  /** null clears a mistaken record, back to "not recorded". */
  attended: Attended,
  /** What the viewer saw; a newer answer by someone else wins. */
  expected: Attended
})
export type AttendanceInput = typeof AttendanceInput.Type

/** Resolves false when nothing was written because the record had changed. */
export const recordAttendanceServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(AttendanceInput))
  .handler(async ({ data }): Promise<boolean> => {
    const { recordAttendanceHandler } = await import('./interview-attendance.effects')
    return recordAttendanceHandler(data)
  })
