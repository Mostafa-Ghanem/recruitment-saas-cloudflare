import { useState, type SyntheticEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Panel } from '@/components/page/panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  loadOfferTemplatesServerFn,
  removeOfferTemplateServerFn,
  saveOfferTemplateServerFn,
  type OfferTemplate,
  type TemplateResult
} from '@/lib/server/offer-templates'
import { OfferFields } from './offer-fields'
import { fieldText, readOffer } from './offer-form'
import { offerWords } from './offer-words'

const words = {
  ar: {
    title: 'قوالب العروض',
    hint: 'راتب وبدلات وشروط جاهزة يبدأ منها فريق التوظيف. تعديل القالب لا يغيّر عرضًا سابقًا.',
    none: 'لا توجد قوالب بعد.',
    loading: 'جارٍ التحميل…',
    loadFailed: 'تعذر تحميل القوالب.',
    add: 'قالب جديد',
    edit: 'تعديل',
    remove: 'حذف',
    named: (action: string, name: string) => `${action}: ${name}`,
    name: 'اسم القالب',
    save: 'حفظ القالب',
    cancel: 'إلغاء',
    taken: 'يوجد قالب بهذا الاسم.',
    stale: 'غيّر شخص آخر هذا القالب قبلك. لم يُحفظ شيء، راجع القائمة الحالية.',
    failed: 'تعذر الحفظ.'
  },
  en: {
    title: 'Offer templates',
    hint: 'Ready pay, allowances and conditions for recruiters to start from. Changing a template changes no earlier offer.',
    none: 'No templates yet.',
    loading: 'Loading…',
    loadFailed: 'Could not load the templates.',
    add: 'New template',
    edit: 'Edit',
    remove: 'Delete',
    named: (action: string, name: string) => `${action}: ${name}`,
    name: 'Template name',
    save: 'Save template',
    cancel: 'Cancel',
    taken: 'A template with this name exists.',
    stale:
      'Someone else changed this template first. Nothing was saved; check the current list.',
    failed: 'Could not save.'
  }
}

/** Administrators keep the company's offer templates in Settings. */
export function OfferTemplates({
  workspaceSlug,
  ar
}: {
  readonly workspaceSlug: string
  readonly ar: boolean
}) {
  const t = words[ar ? 'ar' : 'en']
  const client = useQueryClient()
  const queryKey = ['offer-templates', workspaceSlug]
  const [editing, setEditing] = useState<OfferTemplate | 'new' | null>(null)
  const [invalid, setInvalid] = useState(false)
  const query = useQuery({
    queryKey,
    retry: false,
    queryFn: () => loadOfferTemplatesServerFn({ data: { workspaceSlug } })
  })
  const save = useMutation({
    mutationFn: (run: () => Promise<TemplateResult>) => run(),
    retry: false,
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey })
      if (result.ok) {
        setEditing(null)
      }
    }
  })
  const current = editing === 'new' || !editing ? null : editing

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const offer = readOffer(fields)
    save.reset()
    setInvalid(!offer)
    if (offer) {
      save.mutate(() =>
        saveOfferTemplateServerFn({
          data: {
            workspaceSlug,
            current: current && { id: current.id, revision: current.revision },
            name: fieldText(fields, 'template-name'),
            offer
          }
        })
      )
    }
  }

  function edit(next: OfferTemplate | 'new' | null) {
    save.reset()
    setInvalid(false)
    setEditing(next)
  }

  const refused = save.data && !save.data.ok ? save.data.reason : null
  return (
    <Panel title={t.title} description={t.hint}>
      <div data-offer-templates className="grid min-w-0 max-w-xl gap-4">
        {query.isPending && <output>{t.loading}</output>}
        {query.isError && <p role="alert">{t.loadFailed}</p>}
        {query.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">{t.none}</p>
        )}
        {query.data && query.data.length > 0 && (
          <ul className="divide-y divide-border">
            {query.data.map((template) => (
              <li
                key={template.id}
                className="flex min-w-0 flex-wrap items-center gap-2 py-2"
              >
                <bdi className="min-w-0 wrap-anywhere text-sm font-medium">
                  {template.name}
                </bdi>
                <span className="ms-auto flex gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label={t.named(t.edit, template.name)}
                    onClick={() => edit(template)}
                  >
                    {t.edit}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={save.isPending}
                    aria-label={t.named(t.remove, template.name)}
                    onClick={() =>
                      save.mutate(() =>
                        removeOfferTemplateServerFn({
                          data: {
                            workspaceSlug,
                            current: { id: template.id, revision: template.revision }
                          }
                        })
                      )
                    }
                  >
                    {t.remove}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {editing ? (
          <form
            key={current?.id ?? 'new'}
            className="grid min-w-0 gap-4 rounded-xl border border-border p-3"
            onSubmit={submit}
          >
            <Label className="grid gap-1.5">
              <span>{t.name}</span>
              <Input
                name="template-name"
                dir="auto"
                required
                maxLength={120}
                defaultValue={current?.name}
              />
            </Label>
            <OfferFields
              workspaceSlug={workspaceSlug}
              ar={ar}
              t={offerWords[ar ? 'ar' : 'en']}
              offer={current?.offer}
              forTemplate
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={save.isPending}>
                {t.save}
              </Button>
              <Button type="button" variant="outline" onClick={() => edit(null)}>
                {t.cancel}
              </Button>
            </div>
          </form>
        ) : (
          <Button type="button" className="w-fit" onClick={() => edit('new')}>
            {t.add}
          </Button>
        )}
        {(invalid || save.isError || refused) && (
          <p role="alert" className="text-sm text-destructive">
            {invalid && offerWords[ar ? 'ar' : 'en'].invalid}
            {save.isError && t.failed}
            {refused === 'name' && t.taken}
            {refused === 'stale' && t.stale}
          </p>
        )}
      </div>
    </Panel>
  )
}
