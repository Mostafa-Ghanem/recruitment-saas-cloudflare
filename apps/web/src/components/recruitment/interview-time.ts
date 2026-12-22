import { DateTime, Option } from 'effect'

/**
 * Reads a `datetime-local` value as wall-clock time in the viewer's account
 * zone, the same zone the Today window uses, and returns the UTC instant.
 */
export function zonedInterviewTime(value: string, timeZone: string) {
  const wall = DateTime.make(`${value}Z`)
  if (Option.isNone(wall)) {
    return null
  }
  const zoned = DateTime.makeZoned(wall.value, {
    timeZone,
    adjustForTimeZone: true,
    disambiguation: 'compatible'
  })
  return Option.isNone(zoned)
    ? null
    : new Date(DateTime.toEpochMillis(zoned.value)).toISOString()
}

/** Today's date in the viewer's zone, as a date input writes it. */
export function calendarDay(timeZone: string) {
  const now = DateTime.makeZoned(Date.now(), { timeZone })
  return Option.isNone(now) ? '' : DateTime.formatIsoDate(now.value)
}
