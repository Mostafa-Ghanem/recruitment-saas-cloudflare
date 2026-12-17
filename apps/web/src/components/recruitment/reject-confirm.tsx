import { useRef } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'

/** The application a rejection would close, named so the reader can check it. */
export type RejectRequest = { name: string; jobTitle: string }

/**
 * An in-app confirmation before any rejection (2D.6). It names the person and
 * the job, starts on the safe choice, and treats Escape or the backdrop as
 * keeping the application, so a stray click or keypress on a stage control
 * never rejects anyone. `onConfirm` runs before `onClose`.
 */
export function RejectConfirm({
  request,
  ar,
  onConfirm,
  onClose
}: {
  request: RejectRequest | null
  ar: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const keep = useRef<HTMLButtonElement>(null)
  return (
    <AlertDialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      {/* Focus starts on keeping the application: the default must be safe. */}
      <AlertDialogContent
        dir={ar ? 'rtl' : 'ltr'}
        lang={ar ? 'ar' : 'en'}
        initialFocus={keep}
      >
        {request && (
          <>
            <AlertDialogTitle className="text-base font-semibold">
              {ar ? 'رفض طلب ' : 'Reject '}
              <bdi>{request.name}</bdi>?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              {ar ? 'سيُغلق الطلب على وظيفة ' : 'The application for '}
              <bdi className="font-medium text-foreground">{request.jobTitle}</bdi>
              {ar
                ? ' وينتقل إلى «مرفوض». يمكن نقله لاحقًا إلى مرحلة أخرى، ويبقى الرفض في سجل المراحل.'
                : ' closes and moves to Rejected. It can be moved to another stage later, and the rejection stays in the stage history.'}
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel ref={keep}>
                {ar ? 'تراجع' : 'Keep application'}
              </AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onConfirm}>
                {ar ? 'رفض ' : 'Reject '}
                <bdi>{request.name}</bdi>
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
