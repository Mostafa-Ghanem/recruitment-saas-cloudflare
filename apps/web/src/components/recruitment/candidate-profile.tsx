import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import {
  loadCandidateProfileServerFn,
  type CandidateProfileActivity,
  type CandidateProfileApplication,
  type CandidateProfileEmployee
} from '@/lib/server/recruitment-profile'
import { RecruitmentCv } from './recruitment-cv'

const dateTimes = {
  ar: new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })
}
// Start dates are calendar days; format them without shifting the zone.
const days = {
  ar: new Intl.DateTimeFormat('ar-u-ca-gregory', {
    dateStyle: 'medium',
    timeZone: 'UTC'
  }),
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
}

const copy = {
  ar: {
    title: 'ملف المرشح',
    description: 'بيانات الشخص وطلباته في هذه الشركة حسب صلاحياتك.',
    loading: 'جارٍ تحميل ملف المرشح…',
    failed: 'تعذر تحميل ملف المرشح.',
    retry: 'إعادة المحاولة',
    since: 'في قاعدة المرشحين منذ',
    email: 'البريد الإلكتروني',
    phone: 'الهاتف',
    applications: 'الطلبات',
    noApplications: 'لا توجد طلبات متاحة لك.',
    applied: 'تاريخ التقديم',
    history: 'سجل المراحل',
    publicForm: 'من نموذج التقديم',
    interviews: 'المقابلات',
    scheduled: 'الموعد',
    feedback: 'التقييمات',
    yours: 'تقييمك',
    offers: 'العروض',
    notes: 'الملاحظات',
    handoff: 'الإحالة للموارد البشرية',
    cv: 'السيرة الذاتية',
    cvAttached: 'مرفقة',
    cvMissing: 'غير مرفقة',
    employee: 'ملف الموظف',
    startDate: 'تاريخ المباشرة',
    department: 'القسم',
    onboarding: 'التهيئة',
    documents: 'المستندات',
    access: 'الصلاحيات',
    orientation: 'التعريف',
    done: 'مكتمل',
    pending: 'معلق',
    stages: {
      new: 'جديد',
      screening: 'مراجعة',
      shortlisted: 'القائمة المختصرة',
      interview: 'مقابلة',
      offer: 'عرض',
      hired: 'تم التوظيف',
      rejected: 'مرفوض',
      withdrawn: 'انسحب'
    },
    offerStatus: {
      draft: 'مسودة',
      sent: 'تم الإرسال',
      accepted: 'مقبول',
      declined: 'مرفوض'
    }
  },
  en: {
    title: 'Candidate profile',
    description:
      'This person and their applications in this company, as your access allows.',
    loading: 'Loading candidate profile…',
    failed: 'Could not load the candidate profile.',
    retry: 'Retry',
    since: 'In the candidate pool since',
    email: 'Email',
    phone: 'Phone',
    applications: 'Applications',
    noApplications: 'No applications are available to you.',
    applied: 'Applied',
    history: 'Stage history',
    publicForm: 'from the application form',
    interviews: 'Interviews',
    scheduled: 'Scheduled for',
    feedback: 'Feedback',
    yours: 'Your feedback',
    offers: 'Offers',
    notes: 'Notes',
    handoff: 'HR handoff',
    cv: 'CV',
    cvAttached: 'Attached',
    cvMissing: 'Not attached',
    employee: 'Employee record',
    startDate: 'Start date',
    department: 'Department',
    onboarding: 'Onboarding',
    documents: 'Documents',
    access: 'Access',
    orientation: 'Orientation',
    done: 'Done',
    pending: 'Pending',
    stages: {
      new: 'New',
      screening: 'Screening',
      shortlisted: 'Shortlisted',
      interview: 'Interview',
      offer: 'Offer',
      hired: 'Hired',
      rejected: 'Rejected',
      withdrawn: 'Withdrawn'
    },
    offerStatus: {
      draft: 'Draft',
      sent: 'Sent',
      accepted: 'Accepted',
      declined: 'Declined'
    }
  }
} as const

type Copy = (typeof copy)[keyof typeof copy]

function label(map: Record<string, string>, value: string) {
  return map[value] ?? value
}

/**
 * A side sheet with one person and the applications the viewer may see. It
 * renders only what the server returned for the viewer's access, so absent
 * sections stay absent. The caller owns opening, closing and list position.
 */
export function CandidateProfile({
  workspaceSlug,
  applicationId,
  actorId,
  ar,
  onClose
}: {
  workspaceSlug: string
  applicationId: string | null
  actorId: string
  ar: boolean
  onClose: () => void
}) {
  const t = copy[ar ? 'ar' : 'en']
  // Keep the last profile on screen while the sheet animates closed.
  const [shownId, setShownId] = useState(applicationId)
  if (applicationId !== null && applicationId !== shownId) {
    setShownId(applicationId)
  }
  const profile = useQuery({
    queryKey: ['candidate-profile', actorId, workspaceSlug, shownId],
    enabled: shownId !== null,
    retry: false,
    queryFn: () =>
      loadCandidateProfileServerFn({
        data: { workspaceSlug, applicationId: shownId ?? '' }
      })
  })
  const data = profile.data
  return (
    <Sheet
      open={applicationId !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <SheetContent
        side={ar ? 'left' : 'right'}
        dir={ar ? 'rtl' : 'ltr'}
        className="data-[side=left]:w-full data-[side=right]:w-full data-[side=left]:sm:max-w-xl data-[side=right]:sm:max-w-xl"
      >
        <SheetHeader className="border-b">
          <SheetTitle className="text-lg font-semibold">
            {data ? <bdi dir="auto">{data.person.fullName}</bdi> : t.title}
          </SheetTitle>
          <SheetDescription>{t.description}</SheetDescription>
        </SheetHeader>
        <div
          aria-busy={profile.isPending}
          className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4"
        >
          {profile.isPending && (
            <>
              <output className="sr-only">{t.loading}</output>
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-40 rounded-xl" />
              <Skeleton className="h-40 rounded-xl" />
            </>
          )}
          {profile.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-3">
              {t.failed}
              <Button
                type="button"
                variant="outline"
                onClick={() => void profile.refetch()}
              >
                {t.retry}
              </Button>
            </div>
          )}
          {data && (
            <>
              <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
                <dt className="text-muted-foreground">{t.since}</dt>
                <dd>
                  <time dateTime={data.person.createdAt}>
                    {days[ar ? 'ar' : 'en'].format(new Date(data.person.createdAt))}
                  </time>
                </dd>
                {data.person.email && (
                  <>
                    <dt className="text-muted-foreground">{t.email}</dt>
                    <dd dir="ltr" className="text-start wrap-anywhere">
                      <bdi>{data.person.email}</bdi>
                    </dd>
                  </>
                )}
                {data.person.phone && (
                  <>
                    <dt className="text-muted-foreground">{t.phone}</dt>
                    <dd dir="ltr" className="text-start">
                      <bdi>{data.person.phone}</bdi>
                    </dd>
                  </>
                )}
              </dl>
              <h3 className="text-base font-semibold">{t.applications}</h3>
              {data.applications.length === 0 && (
                <p className="text-muted-foreground">{t.noApplications}</p>
              )}
              {data.applications.map((application) => (
                <ApplicationSection
                  key={application.id}
                  application={application}
                  employee={
                    data.employee?.applicationId === application.id
                      ? data.employee
                      : null
                  }
                  current={application.id === shownId}
                  workspaceSlug={workspaceSlug}
                  ar={ar}
                  t={t}
                />
              ))}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function ApplicationSection({
  application,
  employee,
  current,
  workspaceSlug,
  ar,
  t
}: {
  application: CandidateProfileApplication
  employee: CandidateProfileEmployee | null
  current: boolean
  workspaceSlug: string
  ar: boolean
  t: Copy
}) {
  const dates = dateTimes[ar ? 'ar' : 'en']
  const titleId = `candidate-profile-${application.id}`
  function of(kind: CandidateProfileActivity['kind']) {
    return application.activities.filter((activity) => activity.kind === kind)
  }
  const groups = [
    ['interviews', of('interview')],
    ['feedback', of('feedback')],
    ['offers', of('offer')],
    ['notes', of('note')],
    ['handoff', of('handoff')]
  ] as const
  return (
    <section
      aria-labelledby={titleId}
      data-application-id={application.id}
      className={`grid gap-4 rounded-xl border p-3 sm:p-4 ${current ? 'border-primary/60' : 'border-border'}`}
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <h4 id={titleId} className="min-w-0 font-semibold wrap-anywhere">
          <bdi dir="auto">{application.jobTitle}</bdi>
        </h4>
        <Badge variant="neutral">{label(t.stages, application.stage)}</Badge>
        <span className="text-xs text-muted-foreground ms-auto">
          {t.applied}{' '}
          <time dateTime={application.createdAt}>
            {dates.format(new Date(application.createdAt))}
          </time>
        </span>
      </div>
      {application.history.length > 0 && (
        <div className="grid gap-2">
          <h5 className="font-medium">{t.history}</h5>
          <ol className="grid gap-1.5 border-s ps-3 text-xs">
            {application.history.map((event) => (
              <li key={event.id} className="flex flex-wrap items-baseline gap-x-2">
                <span>
                  {event.fromStage
                    ? `${label(t.stages, event.fromStage)} ${ar ? '←' : '→'} `
                    : ''}
                  {label(t.stages, event.toStage)}
                </span>
                {!event.changedByTeam && (
                  <span className="text-muted-foreground">{t.publicForm}</span>
                )}
                <time
                  dateTime={event.createdAt}
                  className="text-muted-foreground ms-auto"
                >
                  {dates.format(new Date(event.createdAt))}
                </time>
              </li>
            ))}
          </ol>
        </div>
      )}
      {groups.map(([key, items]) =>
        items.length === 0 ? null : (
          <div key={key} className="grid gap-2">
            <h5 className="font-medium">{t[key]}</h5>
            <ul className="grid gap-2 divide-y">
              {items.map((item) => (
                <li key={item.id} className="grid gap-1 pt-2 first:pt-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    {item.kind === 'feedback' && item.mine && (
                      <Badge variant="info">{t.yours}</Badge>
                    )}
                    {item.score !== null && (
                      <bdi className="font-medium">{item.score}/5</bdi>
                    )}
                    {item.offerStatus && (
                      <Badge variant="outline">
                        {label(t.offerStatus, item.offerStatus)}
                      </Badge>
                    )}
                    <time
                      dateTime={item.createdAt}
                      className="text-xs text-muted-foreground ms-auto"
                    >
                      {dates.format(new Date(item.createdAt))}
                    </time>
                  </div>
                  {item.scheduledAt && (
                    <p>
                      {t.scheduled}{' '}
                      <time dateTime={item.scheduledAt}>
                        {dates.format(new Date(item.scheduledAt))}
                      </time>
                    </p>
                  )}
                  {item.details && (
                    <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">
                      {item.details}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      )}
      {application.cv !== null && (
        <div className="grid gap-2">
          <h5 className="font-medium">
            {t.cv}{' '}
            <span className="text-xs font-normal text-muted-foreground">
              ({application.cv ? t.cvAttached : t.cvMissing})
            </span>
          </h5>
          <RecruitmentCv
            applicationId={application.id}
            workspaceSlug={workspaceSlug}
            ar={ar}
          />
        </div>
      )}
      {employee && (
        <div className="grid gap-2">
          <h5 className="font-medium">{t.employee}</h5>
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
            <dt className="text-muted-foreground">{t.startDate}</dt>
            <dd>
              <time dateTime={employee.startDate}>
                {days[ar ? 'ar' : 'en'].format(
                  new Date(`${employee.startDate}T00:00:00Z`)
                )}
              </time>
            </dd>
            {employee.department && (
              <>
                <dt className="text-muted-foreground">{t.department}</dt>
                <dd>
                  <bdi dir="auto">{employee.department}</bdi>
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">{t.onboarding}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {(['documents', 'access', 'orientation'] as const).map((task) => (
                <Badge key={task} variant={employee[task] ? 'ok' : 'warn'}>
                  {t[task]}: {employee[task] ? t.done : t.pending}
                </Badge>
              ))}
            </dd>
          </dl>
        </div>
      )}
    </section>
  )
}
