import { getLocale } from '@b2b-saas-starter/i18n/runtime'
import { LanguageSwitcher } from '@/components/language-switcher'
import { pickOptionalStrings } from '@/lib/utils'
import { OfferReply } from '@/components/recruitment/offer-reply'
import { Button } from '@/components/ui/button'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { BriefcaseBusinessIcon, MapPinIcon, ArrowUpRightIcon } from 'lucide-react'
import { publicCareersServerFn } from '@/lib/server/public-careers'
import { PublicApplicationForm } from '@/components/recruitment/public-application-form'

const trackingKeys = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content'
] as const
type CareersSearch = { page?: number } & Partial<
  Record<(typeof trackingKeys)[number], string>
>

export const Route = createFileRoute('/careers/$workspaceSlug')({
  validateSearch: (search): CareersSearch => {
    const page = Number.isSafeInteger(search.page) ? Number(search.page) : 1
    const result: CareersSearch = {}
    if (page > 1) {
      result.page = page
    }
    const params = pickOptionalStrings(search, trackingKeys)
    for (const key of trackingKeys) {
      const value =
        params[key] ??
        (Number.isFinite(search[key]) ? String(Number(search[key])) : undefined)
      if (value !== undefined) {
        result[key] = value.slice(0, 200)
      }
    }
    return result
  },
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ params, deps }) =>
    publicCareersServerFn({
      data: { workspaceSlug: params.workspaceSlug, page: deps.page }
    }),
  component: CareersRoute,
  head: ({ loaderData }) => ({
    meta: [
      {
        title: [loaderData?.company, getLocale() === 'ar' ? 'الوظائف' : 'Careers']
          .filter(Boolean)
          .join(' | ')
      },
      {
        name: 'description',
        content:
          getLocale() === 'ar'
            ? 'الوظائف المتاحة وفرص العمل.'
            : 'Open positions and career opportunities.'
      },
      { name: 'robots', content: 'noindex,nofollow' }
    ]
  })
})

function CareersRoute() {
  const data = Route.useLoaderData()
  const locale = getLocale()
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const ar = locale === 'ar'
  const copy = ar
    ? {
        applyEnabled: 'تقديم سريع بدون إنشاء حساب',
        applyDisabled: 'التقديم الإلكتروني لهذه الوظيفة لم يُفعّل بعد.',
        open: 'قدّم الآن',
        close: 'إغلاق التقديم'
      }
    : {
        applyEnabled: 'Quick application with no account',
        applyDisabled: 'Online applications are not enabled for this role yet.',
        open: 'Apply now',
        close: 'Close application'
      }
  return (
    <main
      lang={locale}
      dir={ar ? 'rtl' : 'ltr'}
      className="min-h-dvh bg-background text-foreground"
    >
      <OfferReply workspaceSlug={data.slug} ar={ar} />
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-2">
            <div className="rounded-xl bg-primary/10 p-2.5">
              <BriefcaseBusinessIcon className="size-6 text-primary-ink" />
            </div>
            <span className="min-w-0 wrap-anywhere text-base font-semibold" dir="auto">
              {data.company || (ar ? 'الوظائف' : 'Careers')}
            </span>
          </div>
          <LanguageSwitcher />
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-5 pb-20 pt-12 sm:pt-20">
        <div className="mb-10 max-w-2xl">
          <span className="mb-3 inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary-ink">
            {ar ? 'انضم لفريقنا' : 'Join our team'}
          </span>
          <h1 className="text-3xl font-bold leading-snug sm:text-5xl">
            {ar ? 'فرصتك الجديدة تبدأ هنا' : 'Your next opportunity starts here'}
          </h1>
          <p className="mt-5 text-base leading-7 text-muted-foreground">
            {ar
              ? 'اكتشف الوظائف المتاحة حاليًا وتعرّف على الفرص المناسبة لخبرتك.'
              : 'Explore open roles and discover opportunities that fit your experience.'}
          </p>
        </div>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-semibold">
            {ar ? 'الوظائف المتاحة' : 'Open positions'}
          </h2>
          <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground">
            {data.totalJobs}
          </span>
        </div>
        {data.jobs.length ? (
          <div className="grid gap-4">
            {data.jobs.map((job) => (
              <article
                key={job.id}
                id={`job-${job.id}`}
                className="min-w-0 wrap-anywhere scroll-mt-10 rounded-2xl border border-border bg-card p-5 sm:p-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <h3 dir="auto" className="text-xl font-semibold">
                      {job.title}
                    </h3>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                      {job.department && <bdi>{job.department}</bdi>}
                      {job.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPinIcon className="size-4" />
                          <bdi>{job.location}</bdi>
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="rounded-full bg-status-ok-soft px-3 py-1.5 text-xs font-semibold text-status-ok">
                    {ar ? 'متاحة الآن' : 'Open'}
                  </span>
                </div>
                {job.description && (
                  <p
                    dir="auto"
                    className="mt-5 whitespace-pre-wrap text-sm leading-7 text-muted-foreground"
                  >
                    {job.description}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">
                    {data.applicationConfig.enabled
                      ? copy.applyEnabled
                      : copy.applyDisabled}
                  </p>
                  {data.applicationConfig.enabled && (
                    <Button
                      type="button"
                      aria-expanded={activeJobId === job.id}
                      aria-controls={
                        activeJobId === job.id ? `apply-${job.id}` : undefined
                      }
                      onClick={() =>
                        setActiveJobId(activeJobId === job.id ? null : job.id)
                      }
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground hover:opacity-90"
                    >
                      <ArrowUpRightIcon aria-hidden className="size-4" />
                      {activeJobId === job.id ? copy.close : copy.open}
                    </Button>
                  )}
                </div>
                {data.applicationConfig.enabled && activeJobId === job.id && (
                  <div id={`apply-${job.id}`}>
                    <PublicApplicationForm
                      key={job.id}
                      workspaceSlug={data.slug}
                      jobId={job.id}
                      jobTitle={job.title}
                      company={data.company}
                      locale={locale}
                      siteKey={data.applicationConfig.siteKey}
                      cvEnabled={data.applicationConfig.cvEnabled}
                      privacyPolicyUrl={data.applicationConfig.privacyPolicyUrl}
                      retentionMonths={data.applicationConfig.retentionMonths}
                      onClose={() => setActiveJobId(null)}
                    />
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-border bg-card p-8 text-center">
            <BriefcaseBusinessIcon className="mb-3 size-9 text-muted-foreground" />
            <h3 className="font-semibold">
              {ar ? 'لا توجد وظائف متاحة حاليًا' : 'No open positions right now'}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {ar
                ? 'تابع الصفحة لمعرفة الفرص الجديدة.'
                : 'Check back for new opportunities.'}
            </p>
          </div>
        )}
        {data.pageCount > 1 && (
          <nav
            aria-label={ar ? 'صفحات الوظائف' : 'Job pages'}
            className="mt-8 flex flex-wrap items-center justify-center gap-4 text-sm"
          >
            {data.page > 1 && (
              <Link
                to="/careers/$workspaceSlug"
                params={{ workspaceSlug: data.slug }}
                search={(previous) => ({ ...previous, page: data.page - 1 })}
                className="rounded-xl border border-border px-4 py-3 hover:bg-muted"
              >
                {ar ? 'السابق' : 'Previous'}
              </Link>
            )}
            <span aria-current="page">
              {ar
                ? `صفحة ${data.page} من ${data.pageCount}`
                : `Page ${data.page} of ${data.pageCount}`}
            </span>
            {data.page < data.pageCount && (
              <Link
                to="/careers/$workspaceSlug"
                params={{ workspaceSlug: data.slug }}
                search={(previous) => ({ ...previous, page: data.page + 1 })}
                className="rounded-xl border border-border px-4 py-3 hover:bg-muted"
              >
                {ar ? 'التالي' : 'Next'}
              </Link>
            )}
          </nav>
        )}
      </div>
    </main>
  )
}
