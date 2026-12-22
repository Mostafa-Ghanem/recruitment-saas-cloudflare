import { Label } from '@/components/ui/label'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { manageCv, type CvInput } from '@/lib/server/recruitment-cv'
import { readCv } from './read-cv'

export function RecruitmentCv({
  applicationId,
  workspaceSlug,
  ar
}: {
  applicationId: string
  workspaceSlug: string
  ar: boolean
}) {
  const [status, setStatus] = useState<{ bytes: number; ready: boolean; scan: string }>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  async function act(action: CvInput['action'], file?: File) {
    if (busy) {
      return
    }
    setConfirm(false)
    setBusy(true)
    setMessage('')
    // oxlint-disable-next-line effect/noTryCatch -- translate server errors at the UI boundary
    try {
      if (file && (!file.size || file.size > 2_097_152)) {
        setMessage(ar ? 'اختر ملف PDF حتى ٢ ميجابايت' : 'Select a PDF up to 2 MB')
        return
      }
      const result = await manageCv({
        data: {
          action,
          applicationId,
          workspaceSlug,
          cv: file ? await readCv(file) : ''
        }
      })
      setStatus({ scan: result.scan, bytes: result.bytes, ready: result.ready })
      if (action === 'download' && result.cv) {
        const link = document.createElement('a')
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(result.cv), (c) => c.charCodeAt(0))], {
            type: 'application/pdf'
          })
        )
        link.href = url
        link.download = 'CV.pdf'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
      if (action === 'delete' || action === 'upload') {
        setMessage(ar ? 'تم الحفظ' : 'Saved')
      }
    } catch {
      setMessage(
        ar
          ? 'تعذر تنفيذ الطلب. تحقق من الملف وأعد المحاولة.'
          : 'Could not complete request. Check the document and retry.'
      )
    } finally {
      setBusy(false)
    }
  }
  const removeText = ar ? 'حذف' : 'Delete'
  const confirmText = ar ? 'تأكيد الحذف النهائي' : 'Permanently delete'
  return (
    <div className="flex w-full flex-wrap items-center gap-2 text-sm">
      <Button
        type="button"
        disabled={busy}
        variant="outline"
        onClick={() => void act('status')}
      >
        {ar ? 'السيرة الذاتية' : 'CV'} {busy ? '…' : ''}
      </Button>
      {status && status.bytes > 0 && (
        <>
          {status.scan === 'clean' || status.scan === 'external' ? (
            <Button type="button" disabled={busy} onClick={() => void act('download')}>
              {ar ? 'تنزيل' : 'Download'} PDF ({Math.ceil(status.bytes / 1024)} KB)
            </Button>
          ) : (
            <span role="status">
              {status.scan === 'blocked'
                ? ar ? 'الملف معزول' : 'File quarantined'
                : ar ? 'بانتظار الفحص. اضغط السيرة الذاتية للتحديث.' : 'Scan pending. Click CV to refresh.'}
            </span>
          )}
          <Button
            type="button"
            disabled={busy}
            variant="destructive"
            onClick={() => (confirm ? void act('delete') : setConfirm(true))}
          >
            {confirm ? confirmText : removeText}
          </Button>
          {confirm && (
            <Button type="button" variant="outline" onClick={() => setConfirm(false)}>
              {ar ? 'إلغاء' : 'Cancel'}
            </Button>
          )}
        </>
      )}
      {status?.bytes === 0 && status.ready && (
        <Label>
          {ar ? 'رفع سيرة ذاتية PDF حتى ٢ ميجابايت' : 'Upload CV (PDF up to 2 MB)'}
          <Input
            disabled={busy}
            type="file"
            accept=".pdf,application/pdf"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) {
                void act('upload', file)
              }
              event.target.value = ''
            }}
          />
        </Label>
      )}
      {status?.bytes === 0 && !status.ready && (
        <span>
          {ar
            ? 'لا توجد سيرة ذاتية. الرفع غير مفعّل.'
            : 'No CV attached. Uploads are disabled.'}
        </span>
      )}
      <output>{message}</output>
    </div>
  )
}
