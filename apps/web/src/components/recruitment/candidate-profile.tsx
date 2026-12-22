import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LockIcon,
  MailIcon,
  Maximize2Icon,
  Minimize2Icon,
  PhoneIcon
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  moveRecruitmentApplicationServerFn,
  type StageAction
} from '@/lib/server/recruitment'
import {
  loadCandidateProfileServerFn,
  type CandidateProfile as Profile,
  type CandidateProfileActivity,
  type CandidateProfileApplication,
  type CandidateProfileEmployee
} from '@/lib/server/recruitment-profile'
import { ContactPanel } from './contact-panel'
import { criteriaLine } from './evaluation-form'
import { FollowUpPanel } from './follow-up-panel'
import { ApplicationSteps } from './application-steps'
import { InterviewSection } from './interview-section'
import { OfferSection } from './offer-section'
import { interviewWords } from './interview-words'
import { RecruitmentCv } from './recruitment-cv'
import { StageEventNote } from './stage-event-note'
import { TestResults } from './test-results'
import { useStageMove, type MoveOutcome } from './use-stage-move'

/** One row of the list the profile was opened from, in its on-screen order. */
export type ProfileSibling = { id: string; name: string }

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
const numbers = { ar: new Intl.NumberFormat('ar-EG'), en: new Intl.NumberFormat('en') }

const STAGES = [
  'new',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn'
] as const
const CLOSED = new Set(['rejected', 'withdrawn'])

const copy = {
  ar: {
    title: 'ملف المرشح',
    description: 'بيانات الشخص وطلباته في هذه الشركة حسب صلاحياتك.',
    loading: 'جارٍ تحميل ملف المرشح…',
    failed: 'تعذر تحميل ملف المرشح.',
    retry: 'إعادة المحاولة',
    since: 'في قاعدة المرشحين منذ',
    contact: 'التواصل',
    email: 'البريد الإلكتروني',
    phone: 'الهاتف',
    noContact: 'لا توجد بيانات تواصل.',
    restricted:
      'بيانات التواصل والسيرة الذاتية وسجل المراحل والطلبات الأخرى متاحة لفريق التوظيف فقط.',
    applications: 'الطلبات',
    applicationsHint: 'لكل طلب مرحلته وسجله. اختر طلبًا لعرضه.',
    noApplications: 'لا توجد طلبات متاحة لك.',
    applied: 'تاريخ التقديم',
    history: 'سجل المراحل',
    publicForm: 'من نموذج التقديم',
    interviews: 'سجل المقابلات',
    scheduled: 'الموعد',
    feedback: 'التقييمات',
    yours: 'تقييمك',
    offers: 'سجل العروض',
    notes: 'الملاحظات',
    handoff: 'الإحالة للموارد البشرية',
    cv: 'السيرة الذاتية',
    cvAttached: 'مرفقة',
    cvMissing: 'غير مرفقة',
    employee: 'ملف الموظف',
    startDate: 'تاريخ المباشرة',
    department: 'القسم',
    onboarding: 'التهيئة',
    tasksDone: (done: string, all: string) => `${done} من ${all} مهام مكتملة`,
    next: 'الإجراء التالي',
    moveTo: (stage: string) => `انقل إلى «${stage}»`,
    otherStage: 'مرحلة أخرى',
    otherStageMenu: 'نقل إلى',
    reject: 'رفض',
    moved: (stage: string) => `نُقل الطلب إلى «${stage}».`,
    rejected: 'رُفض الطلب.',
    conflict: 'غيّر شخص آخر المرحلة قبلك. عُرضت المرحلة الحالية.',
    moveFailed: 'تعذر نقل الطلب. لم يتغير شيء.',
    previous: (name: string) => `المرشح السابق: ${name}`,
    following: (name: string) => `المرشح التالي: ${name}`,
    position: (index: number, total: number) =>
      `${numbers.ar.format(index)} من ${numbers.ar.format(total)}`,
    showing: (name: string, index: number, total: number) =>
      `يُعرض ${name}، ${numbers.ar.format(index)} من ${numbers.ar.format(total)}`,
    noPrevious: 'لا يوجد مرشح سابق',
    noFollowing: 'لا يوجد مرشح تالٍ',
    expand: 'عرض موسع',
    steps: {
      new: 'طلب جديد لم يُراجع. ابدأ الفرز.',
      screening: 'قيد المراجعة. قرّر إن كان يدخل القائمة المختصرة.',
      shortlisted: 'في القائمة المختصرة. انقله إلى المقابلة.',
      interviewNone: 'لا توجد مقابلة محددة. حددها من قسم المقابلات بالأسفل.',
      interviewWaiting: 'بانتظار تقييمات المقابلة.',
      interviewReady: (count: string) => `وصلت التقييمات (${count}). قرّر تقديم عرض.`,
      offerAccepted: 'قُبل العرض. سجّل التعيين.',
      offerDeclined: 'رُفض العرض. انقل الطلب أو أغلقه.',
      offerOpen: 'العرض قيد المتابعة. سجّل التعيين بعد القبول.',
      hired: 'تم التعيين. الاعتماد والتهيئة من صفحة الموافقات.',
      employee: 'تم التعيين وأُنشئ ملف الموظف.',
      closed: 'هذا الطلب مغلق.',
      feedbackDone: 'سُجّل تقييمك لهذا الطلب.',
      feedbackDue: 'سجّل تقييمك بعد المقابلة من قائمة التقييم.',
      assigned: 'تتابع هذا الطلب للاطلاع فقط.'
    },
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
    contact: 'Contact',
    email: 'Email',
    phone: 'Phone',
    noContact: 'No contact details.',
    restricted:
      'Contact details, CVs, the stage history and other applications are for the recruiting team only.',
    applications: 'Applications',
    applicationsHint:
      'Each application keeps its own stage and record. Pick one to view.',
    noApplications: 'No applications are available to you.',
    applied: 'Applied',
    history: 'Stage history',
    publicForm: 'from the application form',
    interviews: 'Interview history',
    scheduled: 'Scheduled for',
    feedback: 'Feedback',
    yours: 'Your feedback',
    offers: 'Offer history',
    notes: 'Notes',
    handoff: 'HR handoff',
    cv: 'CV',
    cvAttached: 'Attached',
    cvMissing: 'Not attached',
    employee: 'Employee record',
    startDate: 'Start date',
    department: 'Department',
    onboarding: 'Onboarding',
    tasksDone: (done: string, all: string) => `${done} of ${all} tasks done`,
    next: 'Next step',
    moveTo: (stage: string) => `Move to ${stage}`,
    otherStage: 'Other stage',
    otherStageMenu: 'Move to',
    reject: 'Reject',
    moved: (stage: string) => `Moved to ${stage}.`,
    rejected: 'Application rejected.',
    conflict: 'Someone else changed the stage first. The current stage is shown.',
    moveFailed: 'Could not move the application. Nothing changed.',
    previous: (name: string) => `Previous candidate: ${name}`,
    following: (name: string) => `Next candidate: ${name}`,
    position: (index: number, total: number) =>
      `${numbers.en.format(index)} of ${numbers.en.format(total)}`,
    showing: (name: string, index: number, total: number) =>
      `Showing ${name}, ${numbers.en.format(index)} of ${numbers.en.format(total)}`,
    noPrevious: 'No previous candidate',
    noFollowing: 'No next candidate',
    expand: 'Wide view',
    steps: {
      new: 'New and not yet reviewed. Start screening.',
      screening: 'In screening. Decide whether to shortlist.',
      shortlisted: 'Shortlisted. Move to interview.',
      interviewNone:
        'No interview is scheduled. Book it from the Interviews section below.',
      interviewWaiting: 'Waiting for interview feedback.',
      interviewReady: (count: string) =>
        `Feedback is in (${count}). Decide on an offer.`,
      offerAccepted: 'The offer was accepted. Record the hire.',
      offerDeclined: 'The offer was declined. Move or close the application.',
      offerOpen: 'Offer in progress. Record the hire once accepted.',
      hired: 'Hired. Approval and onboarding continue in Approvals.',
      employee: 'Hired, with an employee record.',
      closed: 'This application is closed.',
      feedbackDone: 'Your feedback on this application is recorded.',
      feedbackDue: 'Submit your feedback after the interview from your review list.',
      assigned: 'You follow this application read-only.'
    },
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

/** What the reader should do next, and the stage that does it, if any. */
type Step = { text: string; to: string | null }
/** The outcome of the last move, announced under the next step. */
type MoveMessage = { text: string; failed: boolean }

const NO_SIBLINGS: ReadonlyArray<ProfileSibling> = []
// Every view that shows a stage reloads after a move, so lists and numbers agree.
const STAGE_VIEWS = new Set([
  'candidate-profile',
  'recruitment',
  'recruitment-board',
  'recruitment-browser',
  'recruitment-today',
  'recruitment-job',
  'ats-reviews'
])

function label(map: Record<string, string>, value: string) {
  return map[value] ?? value
}

function recruiterStep(
  application: CandidateProfileApplication,
  profile: Profile,
  t: Copy,
  ar: boolean
): Step {
  function activitiesOf(kind: CandidateProfileActivity['kind']) {
    return application.activities.filter((activity) => activity.kind === kind)
  }
  switch (application.stage) {
    case 'new': {
      return { text: t.steps.new, to: 'screening' }
    }
    case 'screening': {
      return { text: t.steps.screening, to: 'shortlisted' }
    }
    case 'shortlisted': {
      return { text: t.steps.shortlisted, to: 'interview' }
    }
    case 'interview': {
      const feedback = activitiesOf('feedback').length
      if (feedback > 0) {
        return {
          text: t.steps.interviewReady(numbers[ar ? 'ar' : 'en'].format(feedback)),
          to: 'offer'
        }
      }
      return {
        text: application.interviews ? t.steps.interviewWaiting : t.steps.interviewNone,
        to: 'offer'
      }
    }
    case 'offer': {
      const status = activitiesOf('offer')[0]?.offerStatus
      if (status === 'declined') {
        return { text: t.steps.offerDeclined, to: null }
      }
      return {
        text: status === 'accepted' ? t.steps.offerAccepted : t.steps.offerOpen,
        to: 'hired'
      }
    }
    case 'hired': {
      return {
        text:
          profile.employee?.applicationId === application.id
            ? t.steps.employee
            : t.steps.hired,
        to: null
      }
    }
    default: {
      return { text: t.steps.closed, to: null }
    }
  }
}

/**
 * What should happen next to one application, from what the viewer may see.
 * Recruiters get the stage that follows; assignees only a status line, since
 * the server refuses them every move.
 */
function nextStep(
  application: CandidateProfileApplication,
  profile: Profile,
  t: Copy,
  ar: boolean
): Step {
  if (profile.access === 'admin' || profile.access === 'recruiter') {
    return recruiterStep(application, profile, t, ar)
  }
  if (application.activities.some((item) => item.kind === 'feedback' && item.mine)) {
    return { text: t.steps.feedbackDone, to: null }
  }
  return {
    text: application.stage === 'interview' ? t.steps.feedbackDue : t.steps.assigned,
    to: null
  }
}

/** Moves one application with the stage the reader saw, and reports the outcome. */
function useProfileMove(workspaceSlug: string, t: Copy) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<MoveMessage | null>(null)
  async function move(
    application: CandidateProfileApplication,
    to: string,
    action?: StageAction
  ): Promise<MoveOutcome> {
    setBusy(true)
    setMessage(null)
    let outcome: MoveOutcome = 'failed'
    let next: MoveMessage = { text: t.moveFailed, failed: true }
    // oxlint-disable-next-line effect/noTryCatch -- UI event boundary: a refused or failed move is announced and nothing changes
    try {
      const result = await moveRecruitmentApplicationServerFn({
        data: {
          workspaceSlug,
          applicationId: application.id,
          stage: to,
          expectedStage: application.stage,
          ...(action && { action })
        }
      })
      outcome = result.ok ? 'moved' : result.reason
      if (!result.ok) {
        next = {
          text: result.reason === 'busy' ? t.moveFailed : t.conflict,
          failed: true
        }
      } else if (to === 'rejected') {
        next = { text: t.rejected, failed: false }
      } else {
        next = { text: t.moved(label(t.stages, to)), failed: false }
      }
      await queryClient.invalidateQueries({
        predicate: (query) => STAGE_VIEWS.has(String(query.queryKey[0]))
      })
    } catch {
      // Announced below; a dialog that asked for the move keeps its entries.
    } finally {
      setMessage(next)
      setBusy(false)
    }
    return outcome
  }
  return { busy, message, setMessage, move }
}

/**
 * The list the profile was opened from, kept as the reader saw it. A move can
 * drop the row from a filtered list; previous and next keep the old order.
 */
function useSiblingOrder(
  siblings: ReadonlyArray<ProfileSibling>,
  applicationId: string | null,
  shownId: string | null
) {
  const [order, setOrder] = useState(siblings)
  const key = siblings.map((row) => row.id).join(' ')
  if (
    key !== order.map((row) => row.id).join(' ') &&
    siblings.some((row) => row.id === applicationId)
  ) {
    setOrder(siblings)
  }
  const index = order.findIndex((row) => row.id === shownId)
  return {
    order,
    index,
    previous: index > 0 ? order[index - 1] : undefined,
    following: index === -1 ? undefined : order[index + 1]
  }
}

/**
 * A side sheet with one person and the applications the viewer may see. It
 * renders only what the server returned for the viewer's access, so absent
 * sections stay absent. The caller owns opening, closing and list position;
 * `siblings` is the list it was opened from, for previous and next.
 */
export function CandidateProfile({
  workspaceSlug,
  applicationId,
  actorId,
  ar,
  onClose,
  siblings = NO_SIBLINGS,
  onNavigate
}: {
  workspaceSlug: string
  applicationId: string | null
  actorId: string
  ar: boolean
  onClose: () => void
  siblings?: ReadonlyArray<ProfileSibling>
  onNavigate?: (applicationId: string) => void
}) {
  const t = copy[ar ? 'ar' : 'en']
  // Keep the last profile on screen while the sheet animates closed.
  const [shownId, setShownId] = useState(applicationId)
  // The application picked in the switcher, reset for each opened profile.
  const [picked, setPicked] = useState<string | null>(null)
  if (applicationId !== null && applicationId !== shownId) {
    setShownId(applicationId)
    setPicked(null)
  }
  const { order, index, previous, following } = useSiblingOrder(
    siblings,
    applicationId,
    shownId
  )
  const [expanded, setExpanded] = useState(false)
  const { busy, message, setMessage, move } = useProfileMove(workspaceSlug, t)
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
  const selected =
    data?.applications.find((application) => application.id === picked) ??
    data?.applications.find((application) => application.id === shownId) ??
    data?.applications[0]
  const stageMove = useStageMove<CandidateProfileApplication>({
    workspaceSlug,
    ar,
    describe: (application) => ({
      applicationId: application.id,
      name: data?.person.fullName ?? '',
      jobTitle: application.jobTitle
    }),
    move
  })
  const listed = order.length > 1 && index !== -1
  function go(row: ProfileSibling | undefined) {
    if (row && onNavigate) {
      setMessage(null)
      onNavigate(row.id)
    }
  }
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
        lang={ar ? 'ar' : 'en'}
        className={cn(
          'data-[side=left]:w-full data-[side=right]:w-full',
          expanded
            ? 'data-[side=left]:sm:max-w-6xl data-[side=right]:sm:max-w-6xl'
            : 'data-[side=left]:sm:max-w-xl data-[side=right]:sm:max-w-xl'
        )}
      >
        <SheetHeader className="gap-2 border-b">
          <SheetTitle className="text-lg font-semibold wrap-anywhere">
            {data ? <bdi dir="auto">{data.person.fullName}</bdi> : t.title}
          </SheetTitle>
          <SheetDescription className="text-sm">
            {selected ? (
              <>
                <bdi dir="auto">{selected.jobTitle}</bdi>
                {' · '}
                {label(t.stages, selected.stage)}
              </>
            ) : (
              t.description
            )}
          </SheetDescription>
          <ProfileNavigation
            listed={listed}
            index={index}
            total={order.length}
            previous={previous}
            following={following}
            busy={busy}
            expanded={expanded}
            ar={ar}
            t={t}
            onGo={go}
            onExpand={() => setExpanded((value) => !value)}
          />
        </SheetHeader>
        <output className="sr-only">
          {data && listed
            ? t.showing(data.person.fullName, index + 1, order.length)
            : ''}
        </output>
        <div
          aria-busy={profile.isPending}
          className="min-h-0 flex-1 overflow-y-auto p-4"
        >
          {profile.isPending && (
            <div className="grid gap-4">
              <output className="sr-only">{t.loading}</output>
              <Skeleton className="h-24 rounded-xl" />
              <Skeleton className="h-40 rounded-xl" />
              <Skeleton className="h-40 rounded-xl" />
            </div>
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
            <div
              className={cn(
                'grid content-start gap-5',
                expanded && 'lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start'
              )}
            >
              <div className="grid min-w-0 content-start gap-5">
                {selected && (
                  <NextStep
                    application={selected}
                    step={nextStep(selected, data, t, ar)}
                    recruiter={data.access === 'admin' || data.access === 'recruiter'}
                    busy={busy}
                    message={message}
                    t={t}
                    onMove={(to) => stageMove.requestMove(selected, to)}
                  />
                )}
                {selected &&
                  (data.access === 'admin' || data.access === 'recruiter') && (
                    <ApplicationSteps
                      key={selected.id}
                      workspaceSlug={workspaceSlug}
                      actorId={actorId}
                      applicationId={selected.id}
                      stage={selected.stage}
                      ar={ar}
                    />
                  )}
                {data.applications.length === 0 && (
                  <p className="text-muted-foreground">{t.noApplications}</p>
                )}
                <ApplicationSwitcher
                  applications={data.applications}
                  selectedId={selected?.id}
                  t={t}
                  onPick={(id) => {
                    setMessage(null)
                    setPicked(id)
                  }}
                />
                {selected && (
                  <FollowUpPanel
                    key={`follow-up-${selected.id}`}
                    workspaceSlug={workspaceSlug}
                    actorId={actorId}
                    applicationId={selected.id}
                    stage={selected.stage}
                    ar={ar}
                  />
                )}
                {selected && (
                  <ApplicationSection
                    key={selected.id}
                    application={selected}
                    employee={
                      data.employee?.applicationId === selected.id
                        ? data.employee
                        : null
                    }
                    workspaceSlug={workspaceSlug}
                    actorId={actorId}
                    recruiter={data.access === 'admin' || data.access === 'recruiter'}
                    email={data.person.email}
                    ar={ar}
                    t={t}
                  />
                )}
              </div>
              <div className="grid min-w-0 content-start gap-5">
                <ContactCard
                  person={data.person}
                  recruiter={data.access === 'admin' || data.access === 'recruiter'}
                  ar={ar}
                  t={t}
                />
                {/* The server sends the phone to recruiters and administrators only. */}
                {selected && data.person.phone && (
                  <ContactPanel
                    key={selected.id}
                    workspaceSlug={workspaceSlug}
                    actorId={actorId}
                    applicationId={selected.id}
                    name={data.person.fullName}
                    job={selected.jobTitle}
                    phone={data.person.phone}
                    ar={ar}
                  />
                )}
              </div>
            </div>
          )}
        </div>
        {stageMove.dialog}
      </SheetContent>
    </Sheet>
  )
}

/** Previous and next within the opening list, and the wide view toggle. */
function ProfileNavigation({
  listed,
  index,
  total,
  previous,
  following,
  busy,
  expanded,
  ar,
  t,
  onGo,
  onExpand
}: {
  listed: boolean
  index: number
  total: number
  previous: ProfileSibling | undefined
  following: ProfileSibling | undefined
  busy: boolean
  expanded: boolean
  ar: boolean
  t: Copy
  onGo: (row: ProfileSibling | undefined) => void
  onExpand: () => void
}) {
  return (
    <nav
      aria-label={ar ? 'التنقل بين المرشحين' : 'Candidate navigation'}
      className="flex flex-wrap items-center gap-2 empty:hidden"
    >
      {listed && (
        <>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={!previous || busy}
            aria-label={previous ? t.previous(previous.name) : t.noPrevious}
            title={previous ? t.previous(previous.name) : undefined}
            onClick={() => onGo(previous)}
          >
            {ar ? <ChevronRightIcon /> : <ChevronLeftIcon />}
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">
            {t.position(index + 1, total)}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={!following || busy}
            aria-label={following ? t.following(following.name) : t.noFollowing}
            title={following ? t.following(following.name) : undefined}
            onClick={() => onGo(following)}
          >
            {ar ? <ChevronLeftIcon /> : <ChevronRightIcon />}
          </Button>
        </>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ms-auto hidden lg:inline-flex"
        aria-pressed={expanded}
        aria-label={t.expand}
        title={t.expand}
        onClick={onExpand}
      >
        {expanded ? <Minimize2Icon /> : <Maximize2Icon />}
      </Button>
    </nav>
  )
}

/** Each application of the person, with its own stage, to view one at a time. */
function ApplicationSwitcher({
  applications,
  selectedId,
  t,
  onPick
}: {
  applications: Array<CandidateProfileApplication>
  selectedId: string | undefined
  t: Copy
  onPick: (applicationId: string) => void
}) {
  if (applications.length < 2) {
    return null
  }
  return (
    <section aria-labelledby="profile-applications" className="grid gap-2">
      <h3 id="profile-applications" className="text-base font-semibold">
        {t.applications}
      </h3>
      <p className="text-xs text-muted-foreground">{t.applicationsHint}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {applications.map((application) => (
          <li key={application.id} className="min-w-0">
            <Button
              type="button"
              variant="outline"
              aria-pressed={application.id === selectedId}
              onClick={() => onPick(application.id)}
              className={cn(
                'h-auto min-h-11 w-full min-w-0 flex-wrap justify-between gap-2 whitespace-normal px-3 py-2 text-start',
                application.id === selectedId && 'border-primary bg-primary/5'
              )}
            >
              <bdi dir="auto" className="min-w-0 font-medium wrap-anywhere">
                {application.jobTitle}
              </bdi>
              <Badge variant="neutral">{label(t.stages, application.stage)}</Badge>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The one place contact details appear, or why they do not. */
function ContactCard({
  person,
  recruiter,
  ar,
  t
}: {
  person: Profile['person']
  recruiter: boolean
  ar: boolean
  t: Copy
}) {
  return (
    <aside
      aria-labelledby="profile-contact"
      className="grid min-w-0 content-start gap-3 rounded-xl border border-border bg-muted/30 p-3 sm:p-4"
    >
      <h3 id="profile-contact" className="text-base font-semibold">
        {t.contact}
      </h3>
      {recruiter ? (
        <>
          {!person.email && !person.phone && (
            <p className="text-muted-foreground">{t.noContact}</p>
          )}
          {(person.email || person.phone) && (
            <ul className="grid gap-2">
              {person.email && (
                <li className="flex min-w-0 items-center gap-2">
                  <MailIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="sr-only">{t.email}: </span>
                  <a
                    href={`mailto:${person.email}`}
                    dir="ltr"
                    className="min-w-0 text-start underline-offset-4 wrap-anywhere hover:underline"
                  >
                    <bdi>{person.email}</bdi>
                  </a>
                </li>
              )}
              {person.phone && (
                <li className="flex min-w-0 items-center gap-2">
                  <PhoneIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="sr-only">{t.phone}: </span>
                  <a
                    href={`tel:${person.phone}`}
                    dir="ltr"
                    className="min-w-0 text-start underline-offset-4 hover:underline"
                  >
                    <bdi>{person.phone}</bdi>
                  </a>
                </li>
              )}
            </ul>
          )}
          {person.createdAt && (
            <p className="text-xs text-muted-foreground">
              {t.since}{' '}
              <time dateTime={person.createdAt}>
                {days[ar ? 'ar' : 'en'].format(new Date(person.createdAt))}
              </time>
            </p>
          )}
        </>
      ) : (
        <p className="flex items-start gap-2 text-muted-foreground">
          <LockIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{t.restricted}</span>
        </p>
      )}
    </aside>
  )
}

function NextStep({
  application,
  step,
  recruiter,
  busy,
  message,
  t,
  onMove
}: {
  application: CandidateProfileApplication
  step: Step
  recruiter: boolean
  busy: boolean
  message: MoveMessage | null
  t: Copy
  onMove: (stage: string) => void
}) {
  const others = STAGES.filter(
    (stage) => stage !== application.stage && stage !== step.to && stage !== 'rejected'
  )
  return (
    <section
      aria-labelledby="profile-next"
      className="grid gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3 sm:p-4"
    >
      <div className="grid gap-1">
        <h3 id="profile-next" className="text-base font-semibold">
          {t.next}
        </h3>
        <p>{step.text}</p>
      </div>
      {recruiter && (
        <div className="flex flex-wrap items-center gap-2">
          {step.to && (
            <Button
              type="button"
              disabled={busy}
              className="h-auto min-h-9 whitespace-normal"
              onClick={() => step.to && onMove(step.to)}
            >
              {t.moveTo(label(t.stages, step.to))}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={busy}
              render={<Button type="button" variant="outline" className="min-h-9" />}
            >
              {t.otherStage}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuGroup>
                <DropdownMenuGroupLabel>{t.otherStageMenu}</DropdownMenuGroupLabel>
                {others.map((stage) => (
                  <DropdownMenuItem key={stage} onClick={() => onMove(stage)}>
                    {label(t.stages, stage)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {!CLOSED.has(application.stage) && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              className="min-h-9 border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive sm:ms-auto"
              onClick={() => onMove('rejected')}
            >
              {t.reject}
            </Button>
          )}
        </div>
      )}
      <p
        role={message?.failed ? 'alert' : 'status'}
        className={cn(
          message ? 'text-sm' : 'sr-only',
          message?.failed ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        {message?.text}
      </p>
    </section>
  )
}

function ApplicationSection({
  application,
  employee,
  workspaceSlug,
  actorId,
  recruiter,
  email,
  ar,
  t
}: {
  application: CandidateProfileApplication
  employee: CandidateProfileEmployee | null
  workspaceSlug: string
  actorId: string
  recruiter: boolean
  email: string | null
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
      className="grid min-w-0 gap-4 rounded-xl border border-border p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 id={titleId} className="min-w-0 text-base font-semibold wrap-anywhere">
          <bdi dir="auto">{application.jobTitle}</bdi>
        </h3>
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
          <h4 className="font-medium">{t.history}</h4>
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
                <StageEventNote
                  reason={event.reason}
                  note={event.note}
                  dueOn={event.dueOn}
                  ar={ar}
                />
              </li>
            ))}
          </ol>
        </div>
      )}
      <InterviewSection
        workspaceSlug={workspaceSlug}
        actorId={actorId}
        application={application}
        email={email}
        ar={ar}
      />
      {recruiter && (
        <TestResults
          workspaceSlug={workspaceSlug}
          actorId={actorId}
          applicationId={application.id}
          ar={ar}
        />
      )}
      {recruiter && (
        <OfferSection
          workspaceSlug={workspaceSlug}
          actorId={actorId}
          applicationId={application.id}
          email={email ?? ''}
          ar={ar}
        />
      )}
      {groups.map(([key, items]) =>
        items.length === 0 ? null : (
          <div key={key} className="grid gap-2">
            <h4 className="font-medium">{t[key]}</h4>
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
                    {item.interviewEvent && (
                      <Badge variant="outline">
                        {interviewWords[ar ? 'ar' : 'en'].events[item.interviewEvent]}
                      </Badge>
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
                  {item.criteria.length > 0 && (
                    <p dir="auto" className="text-muted-foreground">
                      {criteriaLine(item.criteria)}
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
          <h4 className="font-medium">
            {t.cv}{' '}
            <span className="text-xs font-normal text-muted-foreground">
              ({application.cv ? t.cvAttached : t.cvMissing})
            </span>
          </h4>
          <RecruitmentCv
            applicationId={application.id}
            workspaceSlug={workspaceSlug}
            ar={ar}
          />
        </div>
      )}
      {employee && (
        <div className="grid gap-2">
          <h4 className="font-medium">{t.employee}</h4>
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
            <dd>
              {t.tasksDone(
                numbers[ar ? 'ar' : 'en'].format(employee.tasksDone),
                numbers[ar ? 'ar' : 'en'].format(employee.tasks)
              )}
            </dd>
          </dl>
        </div>
      )}
    </section>
  )
}
