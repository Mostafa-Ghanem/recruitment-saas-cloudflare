import { type Locale } from '@b2b-saas-starter/i18n/locale'

function LocaleFlag({ locale }: { readonly locale: Locale }) {
  return (
    <span
      aria-hidden="true"
      className="inline-grid size-5 shrink-0 place-items-center rounded-sm bg-primary/10 text-xs font-semibold text-primary-ink"
    >
      {locale === 'ar' ? 'ع' : 'EN'}
    </span>
  )
}

export { LocaleFlag }
