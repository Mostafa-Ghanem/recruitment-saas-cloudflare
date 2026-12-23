import { type InterviewPlan } from '@/lib/server/interview-plan'
import { interviewModes } from '@/lib/server/interviews'
import { zonedInterviewTime } from './interview-time'

function text(fields: FormData, key: string) {
  const value = fields.get(key)
  return value instanceof File ? '' : (value ?? '').trim()
}

/** The interview the shared fields describe, or null when its time is not valid. */
export function readInterviewPlan(fields: FormData): InterviewPlan | null {
  const timeZone = text(fields, 'stage-zone')
  const startsAt = zonedInterviewTime(text(fields, 'stage-time'), timeZone)
  const minutes = Number(text(fields, 'stage-minutes'))
  const mode = interviewModes.find((item) => item === fields.get('stage-mode'))
  if (!startsAt || !mode || !Number.isInteger(minutes) || minutes < 5) {
    return null
  }
  return {
    startsAt,
    minutes,
    timeZone,
    mode,
    details: text(fields, 'stage-details'),
    interviewerIds: fields.getAll('stage-interviewer').map(String)
  }
}
