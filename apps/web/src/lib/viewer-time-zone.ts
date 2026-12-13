/** The zone the app formats dates in: the saved account zone, else the device. */
export function viewerTimeZone() {
  const { timeZone, needsTimeZone } = document.documentElement.dataset
  // The server sends UTC as a placeholder until the account has a saved zone.
  if (needsTimeZone === 'true' || !timeZone) {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  }
  return timeZone
}
