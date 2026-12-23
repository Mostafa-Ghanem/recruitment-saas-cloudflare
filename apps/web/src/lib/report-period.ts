/** The longest period one recruitment report may read. */
const MAX_DAYS = 366
const DAY = 86_400_000

/** Whether two calendar days bound a period of one day to one year. */
export function isReportPeriod(from: string, to: string): boolean {
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1
  return days >= 1 && days <= MAX_DAYS
}
