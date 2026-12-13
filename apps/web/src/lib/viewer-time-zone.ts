/** The zone the app formats dates in: the saved account zone, else the device. */
export function viewerTimeZone() {
  return (
    document.documentElement.dataset.timeZone ??
    Intl.DateTimeFormat().resolvedOptions().timeZone
  )
}
