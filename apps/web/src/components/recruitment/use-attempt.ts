import { useState } from 'react'

/** One server call at a time; `notice` is its message or the failure line. */
export function useAttempt(failure: string) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function attempt(task: () => Promise<string>) {
    setBusy(true)
    setNotice('')
    // oxlint-disable-next-line effect/noTryCatch -- UI event boundary
    try {
      setNotice(await task())
    } catch {
      setNotice(failure)
    } finally {
      setBusy(false)
    }
  }
  return { busy, notice, attempt }
}
