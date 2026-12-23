import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { type RecruitmentJob } from '@/lib/server/recruitment'
import { saveJobTemplateServerFn } from '@/lib/server/requisitions'
import { careersPath } from './careers-path'

const words = {
  ar: {
    linkTitle: 'رابط التقديم بمصدر وحملة',
    source: 'المصدر',
    campaign: 'الحملة',
    copy: 'نسخ الرابط',
    copied: 'نُسخ الرابط.',
    copyFailed: 'تعذر النسخ. انسخ الرابط من الحقل.',
    link: 'الرابط',
    templateTitle: 'حفظ كقالب',
    templateName: 'اسم القالب',
    save: 'حفظ القالب',
    saved: 'حُفظ القالب.',
    duplicate: 'يوجد قالب بهذا الاسم.',
    failed: 'تعذر حفظ القالب.'
  },
  en: {
    linkTitle: 'Application link with source and campaign',
    source: 'Source',
    campaign: 'Campaign',
    copy: 'Copy link',
    copied: 'Link copied.',
    copyFailed: 'Could not copy. Copy the link from the field.',
    link: 'Link',
    templateTitle: 'Save as template',
    templateName: 'Template name',
    save: 'Save template',
    saved: 'Template saved.',
    duplicate: 'A template with this name exists.',
    failed: 'The template could not be saved.'
  }
}

const field =
  'h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground'

export function JobShare({
  workspaceSlug,
  actorId,
  job,
  ar
}: {
  workspaceSlug: string
  actorId: string
  job: RecruitmentJob
  ar: boolean
}) {
  const t = ar ? words.ar : words.en
  const [source, setSource] = useState('')
  const [campaign, setCampaign] = useState('')
  const [copied, setCopied] = useState<'' | 'ok' | 'failed'>('')
  const [name, setName] = useState('')
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: () =>
      saveJobTemplateServerFn({ data: { workspaceSlug, jobId: job.id, name } }),
    retry: false,
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: ['requisitions', actorId, workspaceSlug]
      })
    }
  })
  const path = careersPath(workspaceSlug, job, source, campaign)
  // The origin is only known in the browser; this view renders after a client fetch.
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`

  function copy() {
    void navigator.clipboard.writeText(url).then(
      () => setCopied('ok'),
      () => setCopied('failed')
    )
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {job.status === 'published' && (
        <section
          aria-labelledby="job-link-title"
          className="space-y-3 rounded-xl border border-border p-3"
        >
          <h3 id="job-link-title" className="font-semibold">
            {t.linkTitle}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label className="block">
              <span className="mb-1 block text-sm">{t.source}</span>
              <Input
                name="link-source"
                dir="auto"
                maxLength={100}
                placeholder="linkedin"
                className={field}
                value={source}
                onChange={(e) => {
                  setSource(e.target.value)
                  setCopied('')
                }}
              />
            </Label>
            <Label className="block">
              <span className="mb-1 block text-sm">{t.campaign}</span>
              <Input
                name="link-campaign"
                dir="auto"
                maxLength={100}
                className={field}
                value={campaign}
                onChange={(e) => {
                  setCampaign(e.target.value)
                  setCopied('')
                }}
              />
            </Label>
          </div>
          <Label className="block">
            <span className="mb-1 block text-sm">{t.link}</span>
            <Input name="job-link" readOnly dir="ltr" className={field} value={url} />
          </Label>
          <Button type="button" onClick={copy}>
            {t.copy}
          </Button>
          <output className="block text-sm text-muted-foreground">
            {copied === 'ok' && t.copied}
            {copied === 'failed' && t.copyFailed}
          </output>
        </section>
      )}
      <form
        aria-label={t.templateTitle}
        className="space-y-3 rounded-xl border border-border p-3"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <h3 className="font-semibold">{t.templateTitle}</h3>
        <Label className="block">
          <span className="mb-1 block text-sm">{t.templateName}</span>
          <Input
            name="template-name"
            dir="auto"
            required
            minLength={2}
            maxLength={100}
            className={field}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              save.reset()
            }}
          />
        </Label>
        <Button type="submit" disabled={save.isPending}>
          {t.save}
        </Button>
        <output className="block text-sm text-muted-foreground">
          {save.data?.ok === true && t.saved}
          {save.data?.ok === false && t.duplicate}
          {save.isError && t.failed}
        </output>
      </form>
    </div>
  )
}
