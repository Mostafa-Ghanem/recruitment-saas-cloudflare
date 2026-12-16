import { useState } from 'react'
import { RejectConfirm, type RejectRequest } from './reject-confirm'

/**
 * Holds one item awaiting a rejection decision. `ask` opens the confirmation,
 * and `dialog` renders it; `reject` runs only after the reader confirms.
 */
export function useRejectConfirm<Item>({
  ar,
  describe,
  reject
}: {
  ar: boolean
  describe: (item: Item) => RejectRequest
  reject: (item: Item) => void
}) {
  const [item, setItem] = useState<Item | null>(null)
  const dialog = (
    <RejectConfirm
      ar={ar}
      request={item === null ? null : describe(item)}
      onConfirm={() => {
        if (item !== null) {
          reject(item)
        }
      }}
      onClose={() => setItem(null)}
    />
  )
  return { ask: setItem, dialog }
}
