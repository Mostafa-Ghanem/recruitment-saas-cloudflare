import { useState } from 'react'
import { MessageCircleIcon, PhoneIcon } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { buttonVariants } from '@/lib/button-variants'
import { cn } from '@/lib/utils'
import { type ContactChannel } from '@/lib/server/contact-attempts'
import { whatsappNumber } from '@/lib/whatsapp-number'
import {
  messageTemplates,
  type ContactWords,
  type MessageLanguage,
  type MessageTemplate
} from './contact-words'
import { requisitionField as field } from './requisition-words'

const TEMPLATES = ['intro', 'interview', 'missed', 'cv'] as const

/** An editable message and two links the reader opens. Nothing here is saved. */
export function ContactComposer({
  phone,
  fill,
  ar,
  t,
  onOpen
}: {
  phone: string
  fill: { name: string; job: string; company: string }
  ar: boolean
  t: ContactWords
  onOpen: (channel: ContactChannel) => void
}) {
  const [language, setLanguage] = useState<MessageLanguage>(ar ? 'ar' : 'en')
  const [template, setTemplate] = useState<MessageTemplate>('intro')
  const [message, setMessage] = useState(() => messageTemplates[language].intro(fill))
  const number = whatsappNumber(phone)
  function choose(nextLanguage: MessageLanguage, nextTemplate: MessageTemplate) {
    setLanguage(nextLanguage)
    setTemplate(nextTemplate)
    setMessage(messageTemplates[nextLanguage][nextTemplate](fill))
  }
  const link = cn(buttonVariants({ variant: 'outline' }), 'min-h-11 gap-2')
  return (
    <div className="grid gap-3">
      {number && (
        <>
          <Label className="block min-w-0">
            <span className="mb-2 block text-sm">{t.language}</span>
            <select
              name="message-language"
              className={field}
              value={language}
              onChange={(event) =>
                choose(event.target.value === 'ar' ? 'ar' : 'en', template)
              }
            >
              <option value="ar">{t.languages.ar}</option>
              <option value="en">{t.languages.en}</option>
            </select>
          </Label>
          <Label className="block min-w-0">
            <span className="mb-2 block text-sm">{t.template}</span>
            <select
              name="message-template"
              className={field}
              value={template}
              onChange={(event) =>
                choose(
                  language,
                  TEMPLATES.find((value) => value === event.target.value) ?? 'intro'
                )
              }
            >
              {TEMPLATES.map((value) => (
                <option key={value} value={value}>
                  {t.templates[value]}
                </option>
              ))}
            </select>
          </Label>
          <Label className="block min-w-0">
            <span className="mb-2 block text-sm">{t.message}</span>
            <Textarea
              name="message-text"
              rows={5}
              maxLength={1000}
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              lang={language}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </Label>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <a
          href={`tel:${number ? `+${number}` : phone}`}
          className={link}
          onClick={() => onOpen('phone')}
        >
          <PhoneIcon aria-hidden className="size-4" />
          {t.call}
        </a>
        {number && (
          <a
            href={`https://wa.me/${number}?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={link}
            onClick={() => onOpen('whatsapp')}
          >
            <MessageCircleIcon aria-hidden className="size-4" />
            {t.whatsapp}
          </a>
        )}
      </div>
      {!number && <p className="text-sm text-muted-foreground">{t.noWhatsapp}</p>}
      <p className="text-sm text-muted-foreground">{t.notSent}</p>
    </div>
  )
}
