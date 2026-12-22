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

/** A UTC instant as a `datetime-local` value in the given zone. */
export function wallTime(instant: string, timeZone: string) {
  const zoned = DateTime.makeZoned(instant, { timeZone })
  return Option.isNone(zoned)
    ? ''
    : DateTime.formatIsoZoned(zoned.value).slice(0, 'YYYY-MM-DDTHH:MM'.length)
}

/** A calendar day moved by whole days; days have no zone and no DST. */
export function shiftDay(day: string, by: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

/** The Sunday that starts the day's week. */
export function weekStart(day: string) {
  return shiftDay(day, -new Date(`${day}T00:00:00Z`).getUTCDay())
}

/** An interview's date and hours, written in one zone. */
export function interviewHours(
  slot: { startsAt: string; endsAt: string },
  timeZone: string,
  ar: boolean,
  hoursOnly = false
) {
  const options: Intl.DateTimeFormatOptions = {
    hour: 'numeric',
    minute: '2-digit',
    timeZone
  }
  if (!hoursOnly) {
    options.weekday = 'short'
    options.day = 'numeric'
    options.month = 'short'
    options.year = 'numeric'
  }
  const format = new Intl.DateTimeFormat(ar ? 'ar' : 'en', options)
  return format.formatRange(new Date(slot.startsAt), new Date(slot.endsAt))
}
