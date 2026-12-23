import { Label } from '@/components/ui/label'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { manageCv, type CvInput, type CvStatus } from '@/lib/server/recruitment-cv'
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
  const [status, setStatus] = useState<{
    bytes: number
    ready: boolean
    status: CvStatus
  }>()
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState(false)
  useEffect(() => () => URL.revokeObjectURL(preview), [preview])
  async function act(action: CvInput['action'], file?: File, look = false) {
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
      const scope = { applicationId, workspaceSlug }
      let result = await manageCv({
        data: { ...scope, action, cv: file ? await readCv(file) : '' }
      })
      const summary = {
        bytes: result.bytes,
        ready: result.ready,
        status: result.status
      }
      setStatus(summary)
      if (action === 'delete') {
        setPreview('')
      }
      // One click opens an attached CV: asking for it also fetches the file.
      if (action === 'status' && result.status === 'clean') {
        result = await manageCv({ data: { ...scope, action: 'download', cv: '' } })
      }
      if (result.cv) {
        const link = document.createElement('a')
        // oxlint-disable-next-line react-doctor/no-create-object-url-without-revoke -- revoked after the download, or when the preview closes
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(result.cv), (c) => c.charCodeAt(0))], {
            type: 'application/pdf'
          })
        )
        if (look) {
          setPreview(url)
          return
        }
        link.href = url
        link.download = 'CV.pdf'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
      if (action === 'delete' || (action === 'upload' && result.status === 'clean')) {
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
  const closeText = ar ? 'إغلاق المعاينة' : 'Close preview'
  const openText = ar ? 'معاينة' : 'Preview'
  const previewText = preview ? closeText : openText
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
          {status.status === 'clean' && (
            <>
              <Button
                type="button"
                disabled={busy}
                onClick={() => void act('download')}
              >
                {ar ? 'تنزيل' : 'Download'} PDF ({Math.ceil(status.bytes / 1024)} KB)
              </Button>
              <Button
                type="button"
                disabled={busy}
                variant="outline"
                aria-expanded={preview !== ''}
                onClick={() =>
                  preview ? setPreview('') : void act('download', undefined, true)
                }
              >
                {previewText}
              </Button>
            </>
          )}
          {status.status === 'pending' && (
            <>
              <span className="basis-full">
                {ar
                  ? 'الملف محجوز حتى يثبت الفحص سلامته. لا يمكن معاينته أو تنزيله.'
                  : 'The file is held until a scan finds it clean. It cannot be previewed or downloaded.'}
              </span>
              {status.ready && (
                <Button
                  type="button"
                  disabled={busy}
                  variant="outline"
                  onClick={() => void act('rescan')}
                >
                  {ar ? 'أعد الفحص' : 'Scan again'}
                </Button>
              )}
            </>
          )}
          {status.status === 'rejected' && (
            <span className="basis-full text-destructive">
              {ar
                ? 'رفض الفحص هذا الملف. لا يمكن فتحه. احذفه ثم ارفع ملفًا آخر.'
                : 'The scan rejected this file. It cannot be opened. Delete it, then upload another.'}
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
      {preview && (
        // oxlint-disable-next-line react/iframe-missing-sandbox -- the browser's PDF viewer does not run in a sandboxed frame; the source is a blob typed application/pdf
        <iframe
          title={ar ? 'معاينة السيرة الذاتية' : 'CV preview'}
          src={preview}
          className="h-96 w-full basis-full rounded-md border"
        />
      )}
    </div>
  )
}
