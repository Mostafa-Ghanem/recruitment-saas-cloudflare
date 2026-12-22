import { getLocale } from '@b2b-saas-starter/i18n/runtime'
import { causeMessage } from '@/lib/cause-message'
import { PendingHires } from './pending-hires'
import { RecruitmentPlan } from './recruitment-plan'
import { RecruitmentCv } from './recruitment-cv'
import { RecruitmentReport } from './recruitment-report'
import { Requisitions } from './requisitions'
import { CandidateImport } from './candidate-import'
import { TalentPool } from './talent-pool'
import { RecruitmentMail } from './recruitment-mail'
import { loadRequisitionsServerFn } from '@/lib/server/requisitions'
import { HiringPanel } from './hiring-panel'
import { FollowUpLine } from './follow-up-line'
import { RecruitmentToday, type TodayMetric } from './recruitment-today'
import { todayFilters } from '@/lib/server/recruitment-today'
import { RecruitmentBoard, type BoardPosition } from './recruitment-board'
import { CandidateProfile, type ProfileSibling } from './candidate-profile'
import { StageEventNote } from './stage-event-note'
import { InterviewCalendar } from './interview-calendar'
import { useStageMove, type MoveOutcome } from './use-stage-move'
import { RecruitmentJobDetailView } from './recruitment-job-detail'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/lib/button-variants'
import {
  BriefcaseBusinessIcon,
  CalendarDaysIcon,
  CirclePlusIcon,
  FileUserIcon,
  MapPinIcon,
  SearchIcon,
  UsersRoundIcon,
  XIcon,
  ArrowUpRightIcon,
  KanbanIcon,
  ListIcon
} from 'lucide-react'
import {
  addRecruitmentCandidateServerFn,
  createRecruitmentJobServerFn,
  editRecruitmentJobServerFn,
  moveRecruitmentApplicationServerFn,
  updateRecruitmentJobStatusServerFn,
  loadRecruitmentApplicationHistoryServerFn,
  loadRecruitmentServerFn,
  type RecruitmentStageEvent,
  type StageAction,
  type RecruitmentOverview
} from '@/lib/server/recruitment'
import { WorkspaceShell } from '@/components/workspace-shell'

type Tab = 'jobs' | 'candidates'
type CandidateView = 'list' | 'board' | 'calendar'
type Dialog = 'job' | 'candidate' | null
type FormJob = {
  title: string
  department: string
  location: string
  employmentType: string
  description: string
}
type FormCandidate = { jobId: string; fullName: string; phone: string; email: string }

const stages = [
  'new',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn'
] as const
const initialJob: FormJob = {
  title: '',
  department: '',
  location: '',
  employmentType: 'full_time',
  description: ''
}
const initialCandidate: FormCandidate = {
  jobId: '',
  fullName: '',
  phone: '',
  email: ''
}

const words = {
  ar: {
    eyebrow: 'مساحة العمل / إدارة المواهب',
    title: 'إدارة التوظيف',
    intro: 'تابع الوظائف وطلبات التوظيف من التقديم حتى التعيين.',
    newJob: 'وظيفة جديدة',
    editJob: 'تعديل الوظيفة',
    saveChanges: 'حفظ التعديلات',
    viewPublic: 'عرض الصفحة العامة',
    addCandidate: 'إضافة مرشح',
    jobs: 'الوظائف',
    applicants: 'المرشحون',
    published: 'وظائف منشورة',
    inInterview: 'في المقابلة',
    search: 'ابحث عن وظيفة أو مرشح...',
    all: 'الكل',
    live: 'منشورة',
    draft: 'مسودات',
    draftBadge: 'مسودة',
    closed: 'مغلقة',
    publish: 'نشر الوظيفة',
    unpublish: 'إيقاف النشر',
    closeJob: 'إغلاق الوظيفة',
    emptyJobs: 'لا توجد وظائف بعد',
    emptyJobsBody: 'أضف وظيفة لنشرها وربط المرشحين بها.',
    emptyCandidates: 'لا يوجد مرشحون بعد',
    emptyCandidatesBody: 'أضف أول مرشح واختر الوظيفة المتقدم لها.',
    jobTitle: 'المسمى الوظيفي',
    department: 'القسم',
    location: 'الموقع',
    employment: 'نوع الدوام',
    description: 'الوصف الوظيفي',
    fullTime: 'دوام كامل',
    partTime: 'دوام جزئي',
    contract: 'عقد',
    internship: 'تدريب',
    name: 'اسم المرشح',
    phone: 'رقم الجوال',
    email: 'البريد الإلكتروني',
    job: 'الوظيفة',
    stage: 'مرحلة التوظيف',
    cancel: 'إلغاء',
    saveJob: 'حفظ كمسودة',
    saveCandidate: 'إضافة المرشح',
    quickJob: 'إنشاء وظيفة',
    quickCandidate: 'مرشح جديد',
    jobHint: 'أدخل المسمى الوظيفي. يمكنك استكمال التفاصيل لاحقًا.',
    candidateHint: 'أدخل الاسم ورقم الهاتف أو البريد الإلكتروني.',
    saved: 'تم الحفظ بنجاح',
    alreadyExists: 'المرشح متقدم بالفعل للوظيفة، لم يتم تكرار طلبه.',
    failed: 'تعذر حفظ التغيير. حاول مرة أخرى.',
    noMatches: 'لا توجد نتائج مطابقة',
    apply: 'طلب توظيف',
    chooseJob: 'اختر الوظيفة',
    open: 'مفتوحة',
    warning: 'الوظائف والمرشحون هنا خاصون بالشركة الحالية.',
    new: 'جديد',
    screening: 'مراجعة',
    shortlisted: 'القائمة المختصرة',
    interview: 'مقابلة',
    offer: 'عرض',
    hired: 'تم التوظيف',
    rejected: 'مرفوض',
    withdrawn: 'انسحب',
    candidatesTotal: 'طلبات التوظيف',
    attentionTitle: 'تحتاج انتباهك',
    attentionIntro: 'ابدأ بالطلبات التي تحتاج إجراء، بدل البحث في القوائم.',
    attentionNew: 'طلبات جديدة',
    attentionStale: 'طلبات متأخرة أكثر من 48 ساعة',
    attentionInterviews: 'في مرحلة المقابلة',
    candidateFilterAll: 'كل المراحل',
    filterToday: 'مقابلات اليوم',
    filterEvaluation: 'بانتظار التقييم',
    filterOverdue: 'متابعات متأخرة',
    filterDue: 'متابعات اليوم',
    viewLabel: 'طريقة العرض',
    viewList: 'قائمة',
    viewBoard: 'لوحة',
    viewCalendar: 'تقويم',
    openProfile: (name: string) => `افتح ملف ${name}`,
    stageConflict: 'لم تُحفظ المرحلة: غيّرها عضو آخر قبلك. عرضنا المرحلة الحالية.',
    publishRequirements:
      'قبل نشر الوظيفة، أضف المدينة ووصفًا وظيفيًا واضحًا لا يقل عن 80 حرفًا. يمكنك حفظها كمسودة الآن.',
    privacyTitle: 'إعدادات استقبال التقديمات',
    rolesTitle: 'أدوار فريق التوظيف',
    settingsMoved: 'الإعدادات وأدوار الفريق',
    settingsMovedBody:
      'استقبال الطلبات العام وأدوار التوظيف في صفحة «الإعدادات والفريق».',
    privacyBody:
      'لن يظهر نموذج التقديم حتى تضيف سياسة الخصوصية وتفعّل الاستقبال وتكتمل حماية الموقع.',
    privacyUrlLabel: 'رابط سياسة الخصوصية للشركة (HTTPS)',
    privacyEnable: 'السماح باستقبال طلبات التوظيف',
    privacyConfigured: 'حماية التقديم مهيّأة على الخادم',
    privacyNotConfigured: 'حماية التقديم لم تُفعّل بعد على الخادم — سيظل النموذج مغلقًا.',
    privacySave: 'حفظ إعدادات التقديم',
    previewOnly: 'الحماية والتفعيل إلزاميان قبل استقبال بيانات حقيقية.'
  },
  en: {
    eyebrow: 'Workspace / Talent',
    title: 'Recruitment',
    intro: 'Track job openings and applications from submission to hire.',
    newJob: 'New job',
    editJob: 'Edit job',
    saveChanges: 'Save changes',
    viewPublic: 'View public page',
    addCandidate: 'Add candidate',
    jobs: 'Jobs',
    applicants: 'Candidates',
    published: 'Published jobs',
    inInterview: 'In interviews',
    search: 'Search jobs or candidates...',
    all: 'All',
    live: 'Published',
    draft: 'Drafts',
    draftBadge: 'Draft',
    closed: 'Closed',
    publish: 'Publish job',
    unpublish: 'Unpublish',
    closeJob: 'Close job',
    emptyJobs: 'No jobs yet',
    emptyJobsBody: 'Create a job, publish it, and start organizing candidates.',
    emptyCandidates: 'No candidates yet',
    emptyCandidatesBody: 'Add a candidate and link them to an existing job.',
    jobTitle: 'Job title',
    department: 'Department',
    location: 'Location',
    employment: 'Employment type',
    description: 'Job description',
    fullTime: 'Full time',
    partTime: 'Part time',
    contract: 'Contract',
    internship: 'Internship',
    name: 'Full name',
    phone: 'Mobile number',
    email: 'Email address',
    job: 'Job',
    stage: 'Hiring stage',
    cancel: 'Cancel',
    saveJob: 'Save as draft',
    saveCandidate: 'Add candidate',
    quickJob: 'Create job',
    quickCandidate: 'New candidate',
    jobHint: 'Only the job title is required. You can fill in the details later.',
    candidateHint: 'A name and one contact method are enough.',
    saved: 'Saved successfully',
    alreadyExists:
      'This candidate already applied to this job. No duplicate was created.',
    failed: 'Could not save your changes. Please retry.',
    noMatches: 'No results match your search',
    apply: 'Application',
    chooseJob: 'Choose a job',
    open: 'Open',
    warning: 'Jobs and candidates are private to this workspace.',
    new: 'New',
    screening: 'Screening',
    shortlisted: 'Shortlisted',
    interview: 'Interview',
    offer: 'Offer',
    hired: 'Hired',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
    candidatesTotal: 'Applications',
    attentionTitle: 'Needs your attention',
    attentionIntro: 'Start with the applications that need action.',
    attentionNew: 'New applications',
    attentionStale: 'Waiting over 48 hours',
    attentionInterviews: 'In interview stage',
    candidateFilterAll: 'All stages',
    filterToday: "Today's interviews",
    filterEvaluation: 'Pending evaluation',
    filterOverdue: 'Overdue follow-ups',
    filterDue: 'Follow-ups due today',
    viewLabel: 'View',
    viewList: 'List',
    viewBoard: 'Board',
    viewCalendar: 'Calendar',
    openProfile: (name: string) => `Open ${name}'s profile`,
    stageConflict:
      'Stage not saved: someone else changed it first. Showing the current stage.',
    publishRequirements:
      'Add a location and a clear job description (at least 80 characters) before publishing. You can save a draft now.',
    privacyTitle: 'Application settings',
    rolesTitle: 'Recruitment roles',
    settingsMoved: 'Settings and team roles',
    settingsMovedBody: 'Public intake and recruitment roles live in Settings & team.',
    privacyBody:
      'Public application forms stay hidden until your privacy policy, company opt-in and security keys are configured.',
    privacyUrlLabel: 'Company privacy policy URL (HTTPS)',
    privacyEnable: 'Accept applications',
    privacyConfigured: 'Server security keys are configured',
    privacyNotConfigured:
      'Public intake is not configured on the server. Applications will remain disabled.',
    privacySave: 'Save application settings',
    previewOnly:
      'Security and opt-in are mandatory before receiving real candidate details.'
  }
} as const

const pill =
  'bg-background text-foreground hover:bg-muted inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-wait disabled:opacity-60'
const field =
  'w-full min-h-11 rounded-xl border border-border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-primary/60'
const fieldLabel = 'mb-2 block text-sm font-medium text-foreground'
const historyDateAr = new Intl.DateTimeFormat('ar-u-ca-gregory', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC'
})
const historyDateEn = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC'
})

// oxlint-disable-next-line react-doctor/no-giant-component -- P0 coordinator: split job, candidate and settings panels into separate modules before general availability.
export function RecruitmentDashboard({
  workspaceSlug,
  actorId,
  data,
  systemRole
}: {
  workspaceSlug: string
  actorId: string
  data: RecruitmentOverview
  systemRole?: string | null
}) {
  const queryClient = useQueryClient()
  const lang = getLocale()
  const t = words[lang]
  // The tab, the candidate view and the approvals panel live in the URL, so
  // the sidebar can deep-link to them and Back/Forward retrace them.
  const navigate = useNavigate()
  const routeSearch = useSearch({ strict: false })
  const tab: Tab = routeSearch.tab === 'candidates' ? 'candidates' : 'jobs'
  const view: CandidateView =
    tab === 'candidates' &&
    (routeSearch.view === 'board' || routeSearch.view === 'calendar')
      ? routeSearch.view
      : 'list'
  // A job's detail is its own URL inside the jobs tab (2D.5).
  const jobId = tab === 'jobs' && routeSearch.job ? routeSearch.job : null
  function showJob(id: string | null) {
    void navigate({
      to: '.',
      search: (previous) => ({
        ...previous,
        tab: 'jobs',
        action: undefined,
        view: undefined,
        job: id ?? undefined
      }),
      resetScroll: id !== null
    })
  }
  function showView(nextTab: Tab, nextView: CandidateView = view) {
    void navigate({
      to: '.',
      search: (previous) => ({
        ...previous,
        tab: nextTab,
        action: undefined,
        job: undefined,
        view: nextTab === 'candidates' && nextView !== 'list' ? nextView : undefined
      }),
      resetScroll: false
    })
  }
  function setTab(next: Tab) {
    showView(next)
  }
  function setView(next: CandidateView) {
    showView('candidates', next)
  }
  const [dialog, setDialog] = useState<Dialog>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [candidateStage, setCandidateStage] = useState('all')
  const [hiresOpen, setHiresOpen] = useState(false)
  const [hiresRequest, setHiresRequest] = useState(0)
  const [profileId, setProfileId] = useState<string | null>(null)
  // The rows the profile was opened from, in screen order, for previous/next.
  const [profileSiblings, setProfileSiblings] = useState<ReadonlyArray<ProfileSibling>>(
    []
  )
  // Where the profile was opened from, so closing it returns the reader there.
  const profileOrigin = useRef<{ scroll: number; trigger: HTMLElement | null }>({
    scroll: 0,
    trigger: null
  })
  const [job, setJob] = useState<FormJob>(initialJob)
  const [editingJobId, setEditingJobId] = useState<string | null>(null)
  const [candidate, setCandidate] = useState<FormCandidate>(initialCandidate)
  const [busy, setBusy] = useState(false)
  const templates = useQuery({
    queryKey: ['requisitions', actorId, workspaceSlug, 0],
    enabled: dialog === 'job' && !editingJobId,
    retry: false,
    queryFn: () => loadRequisitionsServerFn({ data: { workspaceSlug, page: 0 } })
  })
  const modalRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const modal = modalRef.current
    if (dialog && modal && !modal.open) {
      modal.showModal()
      // showModal() runs after React has mounted the form, so it moves focus to
      // the first control (Close); hand it to the field the form starts with.
      modal.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
  }, [dialog])
  // Close through the element before unmounting it: the browser returns focus
  // to the control that opened the dialog only inside close(). Clear the state
  // in the same handler, not from the `close` event, which arrives a task later
  // and would shut a dialog reopened in between.
  function closeDialog() {
    modalRef.current?.close()
    setDialog(null)
  }
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null)
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null)
  const [historyItems, setHistoryItems] = useState<
    Record<string, Array<RecruitmentStageEvent> | undefined>
  >({})
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const [boardPosition, setBoardPosition] = useState<BoardPosition>({
    search: '',
    pages: {},
    left: 0,
    tops: {}
  })
  const [page, setPage] = useState(0)
  const [term, setTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 280)
    return () => clearTimeout(timer)
  }, [search])
  const jobsTab = tab === 'jobs'
  const activeFilter = jobsTab ? filter : candidateStage
  const browsing = page > 0 || term !== '' || activeFilter !== 'all'
  // The board loads its own columns; the list query waits until the list shows.
  const listing = jobId ? false : jobsTab || view === 'list'
  const results = useQuery({
    queryKey: [
      'recruitment-browser',
      actorId,
      workspaceSlug,
      tab,
      page,
      term,
      activeFilter
    ],
    enabled: browsing && listing,
    retry: false,
    gcTime: 0,
    queryFn: () =>
      loadRecruitmentServerFn({
        data: {
          workspaceSlug,
          search: term,
          status: jobsTab ? filter : 'all',
          stage: jobsTab ? 'all' : candidateStage,
          jobPage: jobsTab ? page : 0,
          applicantPage: jobsTab ? 0 : page,
          timeZone: viewerTimeZone()
        }
      })
  })
  const visible = browsing ? results.data : data
  const filteredJobs = visible?.jobs ?? []
  const filteredApplications = visible?.applications ?? []
  const hasMore = jobsTab ? visible?.moreJobs : visible?.moreApplications

  // Refreshes the route's own query instead of calling router.invalidate():
  // a router reload re-renders the route, and TanStack Router then scrolls
  // the window to the top, pulling the page away mid-task (seen in a drag
  // right after an earlier move).
  async function refreshOverview() {
    await queryClient.invalidateQueries({
      queryKey: ['recruitment', actorId, workspaceSlug]
    })
  }

  async function act<Result>(
    action: () => Promise<Result>,
    close = false,
    getNotice?: (result: Result) => string
  ): Promise<Result | undefined> {
    let result: Result | undefined
    setBusy(true)
    setError('')
    setNotice('')
    // oxlint-disable-next-line effect/noTryCatch -- UI event boundary converts server failures to accessible notices
    try {
      const saved = await action()
      result = saved
      await refreshOverview()
      await queryClient.invalidateQueries({ queryKey: ['recruitment-today'] })
      await queryClient.invalidateQueries({ queryKey: ['candidate-profile'] })
      await queryClient.invalidateQueries({ queryKey: ['recruitment-job'] })
      await queryClient.invalidateQueries({ queryKey: ['recruitment-plan'] })
      if (browsing && listing) {
        await results.refetch()
      }
      setHistoryItems({})
      setNotice(getNotice ? getNotice(saved) : t.saved)
      if (close) {
        closeDialog()
        setJob(initialJob)
        setEditingJobId(null)
        setCandidate(initialCandidate)
      }
    } catch (error_) {
      const message = causeMessage(error_, t.failed)
      setError(
        message.includes('PUBLISH_DETAILS_REQUIRED') ? t.publishRequirements : message
      )
    } finally {
      setBusy(false)
    }
    return result
  }

  function openProfile(
    applicationId: string,
    siblings?: ReadonlyArray<ProfileSibling>
  ) {
    profileOrigin.current = {
      scroll: window.scrollY,
      trigger:
        document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    setProfileSiblings(
      siblings ??
        filteredApplications.map((app) => ({ id: app.id, name: app.full_name }))
    )
    setProfileId(applicationId)
  }

  // Closing returns to where the reader is now: the opener when they stayed on
  // the same candidate, or the row of the candidate they stepped to, so the
  // list, its filters, page and board columns are exactly as they left them.
  function closeProfile() {
    const current = profileId
    setProfileId(null)
    const { scroll, trigger } = profileOrigin.current
    requestAnimationFrame(() => {
      const row =
        current && trigger?.dataset.profileTrigger !== current
          ? document.querySelector<HTMLElement>(
              `[data-profile-trigger="${CSS.escape(current)}"]`
            )
          : null
      if (row) {
        row.scrollIntoView({ block: 'nearest' })
        row.focus({ preventScroll: true })
        return
      }
      window.scrollTo({ top: scroll })
      trigger?.focus({ preventScroll: true })
    })
  }

  // The list's stage control asks for the target stage's action first.
  const stageMove = useStageMove<RecruitmentOverview['applications'][number]>({
    workspaceSlug,
    ar: lang === 'ar',
    describe: (app) => ({
      applicationId: app.id,
      name: app.full_name,
      jobTitle: app.job_title
    }),
    move: moveFromList
  })

  async function moveFromList(
    app: RecruitmentOverview['applications'][number],
    stage: string,
    action?: StageAction
  ): Promise<MoveOutcome> {
    const result = await act(
      () =>
        moveRecruitmentApplicationServerFn({
          data: {
            workspaceSlug,
            applicationId: app.id,
            stage,
            expectedStage: app.stage,
            ...(action && { action })
          }
        }),
      false,
      (move) => {
        if (move.ok) {
          return t.saved
        }
        return move.reason === 'busy' ? t.failed : t.stageConflict
      }
    )
    if (!result) {
      return 'failed'
    }
    return result.ok ? 'moved' : result.reason
  }

  // The sidebar's "Hiring approvals" entry deep-links here with
  // `?action=hires` (and scrolls to the panel through its hash): the URL
  // opens the pending-hires panel, and closing it drops the action again.
  const approvalsRequested = routeSearch.action === 'hires'
  function changeHiresOpen(next: boolean) {
    setHiresOpen(next)
    if (!next && approvalsRequested) {
      void navigate({
        to: '.',
        search: (previous) => ({ ...previous, action: undefined }),
        resetScroll: false
      })
    }
  }

  // The debounced term clears too, so the list matches the metric at once.
  function clearSearch() {
    setSearch('')
    setTerm('')
  }

  function openToday(metric: TodayMetric) {
    if (metric === 'approvals') {
      setHiresOpen(true)
      setHiresRequest((count) => count + 1)
      requestAnimationFrame(() =>
        document.querySelector('#ats-hires')?.scrollIntoView({ block: 'start' })
      )
      return
    }
    showView('candidates', 'list')
    setCandidateStage(todayFilters[metric])
    setPage(0)
    clearSearch()
    document.querySelector('#ats-list')?.scrollIntoView({ block: 'start' })
  }

  async function toggleHistory(applicationId: string) {
    if (openHistoryId === applicationId) {
      setOpenHistoryId(null)
      return
    }
    setOpenHistoryId(applicationId)
    if (historyItems[applicationId] !== undefined) {
      return
    }
    setHistoryLoadingId(applicationId)
    // oxlint-disable-next-line effect/noTryCatch -- UI boundary: inline candidate timeline retries on failed network requests
    try {
      const events = await loadRecruitmentApplicationHistoryServerFn({
        data: { workspaceSlug, applicationId }
      })
      setHistoryItems((previous) => ({ ...previous, [applicationId]: events }))
    } catch {
      setError(
        lang === 'ar' ? 'تعذر عرض سجل المرشح.' : 'Could not load candidate history.'
      )
    } finally {
      setHistoryLoadingId(null)
    }
  }

  function openDialog(type: Exclude<Dialog, null>, selectedJobId?: string) {
    setError('')
    if (type === 'job') {
      setEditingJobId(null)
      setJob(initialJob)
    }
    if (type === 'candidate') {
      setCandidate({
        ...initialCandidate,
        jobId: selectedJobId ?? data.jobs[0]?.id ?? ''
      })
    }
    setDialog(type)
  }

  function editJob(item: RecruitmentOverview['jobs'][number]) {
    setJob({
      title: item.title,
      department: item.department,
      location: item.location,
      employmentType: item.employment_type,
      description: item.description
    })
    setEditingJobId(item.id)
    setError('')
    setDialog('job')
  }

  const stageLabels = new Map<string, string>(
    Object.entries({
      new: t.new,
      screening: t.screening,
      shortlisted: t.shortlisted,
      interview: t.interview,
      offer: t.offer,
      hired: t.hired,
      rejected: t.rejected,
      withdrawn: t.withdrawn
    })
  )

  const jobStatusLabels = {
    all: t.all,
    draft: t.draft,
    published: t.live,
    closed: t.closed
  }
  const candidateStageLabels = {
    all: t.candidateFilterAll,
    today: t.filterToday,
    evaluation: t.filterEvaluation,
    overdue: t.filterOverdue,
    due: t.filterDue,
    stale: t.attentionStale,
    new: t.new,
    screening: t.screening,
    shortlisted: t.shortlisted,
    interview: t.interview,
    offer: t.offer,
    rejected: t.rejected,
    withdrawn: t.withdrawn,
    hired: t.hired
  }
  const historyLoadingText = lang === 'ar' ? 'جارٍ التحميل…' : 'Loading…'
  const historyEmptyText = lang === 'ar' ? 'لا يوجد سجل سابق.' : 'No events recorded.'
  const historyActorLabels =
    lang === 'ar'
      ? { team: 'فريق التوظيف', system: 'نظام التقديم' }
      : { team: 'Recruitment team', system: 'Application system' }
  const modalTitles = {
    job: editingJobId ? t.editJob : t.quickJob,
    candidate: t.quickCandidate
  }

  const today = !approvalsRequested && !routeSearch.tab
  const pipelineFilter = lang === 'ar' ? 'تصفية بطاقات المسار' : 'Filter pipeline cards'
  let heading: string = jobsTab ? t.jobs : t.applicants
  if (view === 'board') {
    heading = lang === 'ar' ? 'المسار' : 'Pipeline'
  }
  if (view === 'calendar') {
    heading = lang === 'ar' ? 'المقابلات' : 'Interviews'
  }
  if (today) {
    heading = lang === 'ar' ? 'يومي' : 'My day'
  }
  if (approvalsRequested) {
    heading = lang === 'ar' ? 'الموافقات' : 'Approvals'
  }
  const jobDetail = jobId ? (
    <RecruitmentJobDetailView
      key={jobId}
      workspaceSlug={workspaceSlug}
      actorId={actorId}
      jobId={jobId}
      ar={lang === 'ar'}
      busy={busy}
      statusLabel={(status) =>
        status === 'draft' ? t.draftBadge : jobStatusLabels[status]
      }
      stageLabel={(stage) => stageLabels.get(stage) ?? stage}
      onBack={() => showJob(null)}
      onEdit={editJob}
      onAddCandidate={(id) => openDialog('candidate', id)}
      onStatus={(id, status) =>
        void act(() =>
          updateRecruitmentJobStatusServerFn({
            data: { workspaceSlug, jobId: id, status }
          })
        )
      }
      onOpenProfile={openProfile}
    />
  ) : null
  const showMetrics =
    today ||
    (view === 'list' &&
      !jobsTab &&
      Object.values<string>(todayFilters).includes(candidateStage))
  return (
    <WorkspaceShell
      workspaceSlug={workspaceSlug}
      viewer={{ role: data.viewer.role }}
      systemRole={systemRole}
      layout="wide"
    >
      <section
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="mx-auto w-full min-w-0 max-w-7xl space-y-6 pb-14 font-sans"
      >
        <h1 className={today ? 'sr-only' : 'text-2xl font-semibold'}>{heading}</h1>
        {showMetrics && (
          <RecruitmentToday
            workspaceSlug={workspaceSlug}
            actorId={actorId}
            ar={lang === 'ar'}
            onOpen={openToday}
          />
        )}
        {today && (
          <section
            className="rounded-2xl border border-border bg-card p-5 sm:p-6"
            aria-labelledby="ats-attention-title"
          >
            <div className="mb-4">
              <h2 id="ats-attention-title" className="text-lg font-semibold">
                {t.attentionTitle}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t.attentionIntro}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  label: t.attentionNew,
                  count: data.counts.newApplications,
                  stage: 'new'
                },
                {
                  label: t.attentionStale,
                  count: data.counts.staleApplications,
                  stage: 'stale'
                },
                {
                  label: t.attentionInterviews,
                  count: data.counts.interviewing,
                  stage: 'interview'
                }
              ].map((item) => (
                <Button
                  key={item.label}
                  type="button"
                  variant="outline"
                  className="min-h-12 min-w-0 justify-between gap-2 whitespace-normal rounded-xl border-border bg-background/60 px-4 py-2 text-start hover:border-primary/50 sm:min-h-20 sm:flex-col sm:items-start sm:justify-center"
                  onClick={() => {
                    setTab('candidates')
                    clearSearch()
                    setCandidateStage(item.stage)
                    setPage(0)
                  }}
                >
                  <span className="block text-sm text-muted-foreground">
                    {item.label}
                  </span>
                  <span className="block text-xl font-bold tabular-nums">
                    {item.count}
                  </span>
                </Button>
              ))}
            </div>
          </section>
        )}
        {view !== 'board' && !approvalsRequested && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className={cn(pill, 'flex-1 sm:flex-none')}
              onClick={() => openDialog('candidate')}
              disabled={data.jobs.length === 0}
            >
              <UsersRoundIcon className="size-4" /> {t.addCandidate}
            </Button>
            <Button
              type="button"
              className={cn(primary, 'flex-1 sm:flex-none')}
              onClick={() => {
                showView('jobs')
                openDialog('job')
              }}
            >
              <CirclePlusIcon className="size-4" /> {t.newJob}
            </Button>
          </div>
        )}
        {(notice || error) && (
          <div
            role={error ? 'alert' : 'status'}
            className={cn(
              'flex items-center justify-between rounded-xl border px-4 py-3 text-sm',
              error
                ? 'border-destructive/50 text-destructive'
                : 'border-primary/40 text-foreground'
            )}
          >
            <span>{error || notice}</span>
            <Button
              type="button"
              onClick={() => {
                setNotice('')
                setError('')
              }}
              variant="ghost"
              size="icon"
              aria-label={lang === 'ar' ? 'إخفاء التنبيه' : 'Dismiss'}
            >
              <XIcon className="size-4" />
            </Button>
          </div>
        )}
        {!jobsTab && view === 'list' && !today && !approvalsRequested && (
          <>
            <CandidateImport
              workspaceSlug={workspaceSlug}
              actorId={actorId}
              ar={lang === 'ar'}
            />
            <TalentPool
              workspaceSlug={workspaceSlug}
              actorId={actorId}
              ar={lang === 'ar'}
            />
            <RecruitmentMail
              workspaceSlug={workspaceSlug}
              actorId={actorId}
              ar={lang === 'ar'}
            />
          </>
        )}
        {!approvalsRequested && (
          <div
            id="ats-list"
            className="scroll-mt-20 rounded-2xl border border-border bg-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:p-5">
              <div
                role="tablist"
                aria-label={lang === 'ar' ? 'أقسام التوظيف' : 'Recruitment sections'}
                className="grid w-full grid-cols-2 rounded-xl bg-muted p-1 sm:w-auto"
              >
                <Button
                  role="tab"
                  variant="ghost"
                  type="button"
                  aria-selected={!today && jobsTab}
                  className={cn(
                    'rounded-lg px-2 py-2 text-sm font-medium sm:px-4',
                    !today && jobsTab
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground'
                  )}
                  onClick={() => {
                    setTab('jobs')
                    setPage(0)
                    setSearch('')
                  }}
                >
                  {t.jobs}
                </Button>
                <Button
                  role="tab"
                  variant="ghost"
                  type="button"
                  aria-selected={tab === 'candidates'}
                  className={cn(
                    'rounded-lg px-2 py-2 text-sm font-medium sm:px-4',
                    tab === 'candidates'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground'
                  )}
                  onClick={() => {
                    setTab('candidates')
                    setPage(0)
                    setSearch('')
                  }}
                >
                  {t.applicants}
                </Button>
              </div>
              {!today && !jobId && view !== 'calendar' && (
                <Label className="relative w-full sm:w-72">
                  <SearchIcon
                    aria-hidden
                    className="absolute top-3.5 start-3 size-4 text-muted-foreground"
                  />
                  <span className="sr-only">{t.search}</span>
                  <Input
                    name="recruitment-search"
                    className={cn(field, 'ps-10')}
                    value={search}
                    maxLength={150}
                    onChange={(e) => {
                      setPage(0)
                      setSearch(e.target.value)
                    }}
                    placeholder={view === 'board' ? pipelineFilter : t.search}
                  />
                </Label>
              )}
            </div>
            {!today && (
              <>
                {browsing && listing && results.isError && (
                  <p role="alert">{t.failed}</p>
                )}
                {browsing && listing && results.isPending && (
                  <output>{historyLoadingText}</output>
                )}
                {(!browsing || !listing || results.isSuccess) &&
                  (jobDetail ??
                    (tab === 'jobs' ? (
                      <div className="p-4 sm:p-5">
                        <div className="mb-4 flex flex-wrap gap-2">
                          {(['all', 'published', 'draft', 'closed'] as const).map(
                            (status) => (
                              <Button
                                key={status}
                                type="button"
                                onClick={() => {
                                  setPage(0)
                                  setFilter(status)
                                }}
                                aria-pressed={filter === status}
                                className={cn(
                                  'max-w-full whitespace-normal rounded-full border px-3 py-1.5 text-xs font-medium',
                                  filter === status
                                    ? 'border-primary bg-primary/10 text-primary-ink'
                                    : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                                )}
                              >
                                {jobStatusLabels[status]}
                              </Button>
                            )
                          )}
                        </div>
                        {filteredJobs.length ? (
                          <div className="grid gap-3 lg:grid-cols-2">
                            {filteredJobs.map((item) => (
                              <article
                                key={item.id}
                                className="min-w-0 wrap-anywhere border-b border-border/70 p-3 transition-colors hover:bg-muted/30 sm:p-5"
                              >
                                <div className="mb-4 flex items-start justify-between gap-4">
                                  <div className="min-w-0">
                                    <h2 className="text-lg font-semibold" dir="auto">
                                      <Link
                                        to="."
                                        search={(previous) => ({
                                          ...previous,
                                          tab: 'jobs',
                                          job: item.id
                                        })}
                                        className="rounded-sm outline-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                                      >
                                        <bdi>{item.title}</bdi>
                                      </Link>
                                    </h2>
                                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                      {item.department && <bdi>{item.department}</bdi>}
                                      {item.location && (
                                        <span className="inline-flex items-center gap-1">
                                          <MapPinIcon className="size-3.5" />
                                          <bdi>{item.location}</bdi>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <span
                                    className={cn(
                                      'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
                                      item.status === 'published'
                                        ? 'bg-status-ok-soft text-status-ok'
                                        : 'bg-muted text-muted-foreground'
                                    )}
                                  >
                                    {item.status === 'draft'
                                      ? t.draftBadge
                                      : jobStatusLabels[item.status]}
                                  </span>
                                </div>
                                {item.description && (
                                  <p
                                    dir="auto"
                                    className="mb-4 line-clamp-2 text-sm text-muted-foreground"
                                  >
                                    {item.description}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                                  <span className="text-xs text-muted-foreground">
                                    {t.candidatesTotal} · {item.application_count}
                                  </span>
                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      type="button"
                                      disabled={busy}
                                      className={cn(pill, 'min-h-9 px-3 text-xs')}
                                      onClick={() => editJob(item)}
                                    >
                                      {t.editJob}
                                    </Button>
                                    {item.status !== 'closed' && (
                                      <Button
                                        type="button"
                                        disabled={busy}
                                        className={cn(pill, 'min-h-9 px-3 text-xs')}
                                        onClick={() => openDialog('candidate', item.id)}
                                      >
                                        {t.addCandidate}
                                      </Button>
                                    )}
                                    {item.status === 'published' && (
                                      <a
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        href={`/careers/${encodeURIComponent(workspaceSlug)}?page=${item.public_page}#job-${encodeURIComponent(item.id)}`}
                                        className={cn(pill, 'min-h-9 px-3 text-xs')}
                                      >
                                        {t.viewPublic}{' '}
                                        <ArrowUpRightIcon className="size-3.5" />
                                      </a>
                                    )}
                                    {item.status !== 'closed' && (
                                      <Button
                                        type="button"
                                        disabled={busy}
                                        className={cn(pill, 'min-h-9 px-3 text-xs')}
                                        onClick={() =>
                                          void act(() =>
                                            updateRecruitmentJobStatusServerFn({
                                              data: {
                                                workspaceSlug,
                                                jobId: item.id,
                                                status:
                                                  item.status === 'published'
                                                    ? 'draft'
                                                    : 'published'
                                              }
                                            })
                                          )
                                        }
                                      >
                                        {item.status === 'published'
                                          ? t.unpublish
                                          : t.publish}
                                      </Button>
                                    )}
                                    {item.status !== 'closed' && (
                                      <Button
                                        type="button"
                                        disabled={busy}
                                        variant="ghost"
                                        className="text-xs text-destructive hover:text-destructive"
                                        onClick={() =>
                                          void act(() =>
                                            updateRecruitmentJobStatusServerFn({
                                              data: {
                                                workspaceSlug,
                                                jobId: item.id,
                                                status: 'closed'
                                              }
                                            })
                                          )
                                        }
                                      >
                                        {t.closeJob}
                                      </Button>
                                    )}
                                    {item.status === 'closed' && (
                                      <Button
                                        type="button"
                                        disabled={busy}
                                        className={cn(pill, 'min-h-9 text-xs')}
                                        onClick={() =>
                                          void act(() =>
                                            updateRecruitmentJobStatusServerFn({
                                              data: {
                                                workspaceSlug,
                                                jobId: item.id,
                                                status: 'draft'
                                              }
                                            })
                                          )
                                        }
                                      >
                                        {lang === 'ar'
                                          ? 'إعادة فتح كمسودة'
                                          : 'Reopen as draft'}
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </article>
                            ))}
                          </div>
                        ) : (
                          <EmptyState
                            title={data.jobs.length === 0 ? t.emptyJobs : t.noMatches}
                            description={data.jobs.length === 0 ? t.emptyJobsBody : ''}
                            icon={BriefcaseBusinessIcon}
                            action={
                              data.jobs.length === 0
                                ? { label: t.newJob, onClick: () => openDialog('job') }
                                : undefined
                            }
                          />
                        )}
                      </div>
                    ) : (
                      <div className="p-4 sm:p-5">
                        <fieldset className="mb-4 inline-flex rounded-xl bg-muted p-1">
                          <legend className="sr-only">{t.viewLabel}</legend>
                          {(
                            [
                              ['list', t.viewList, ListIcon],
                              ['board', t.viewBoard, KanbanIcon],
                              ['calendar', t.viewCalendar, CalendarDaysIcon]
                            ] as const
                          ).map(([value, label, Icon]) => (
                            <Button
                              key={value}
                              type="button"
                              variant="ghost"
                              aria-pressed={view === value}
                              onClick={() => setView(value)}
                              className={cn(
                                'rounded-lg px-3 py-1.5 text-sm',
                                view === value
                                  ? 'bg-background text-foreground shadow-sm'
                                  : 'text-muted-foreground'
                              )}
                            >
                              <Icon className="size-4" /> {label}
                            </Button>
                          ))}
                        </fieldset>
                        {view === 'calendar' && (
                          <InterviewCalendar
                            workspaceSlug={workspaceSlug}
                            actorId={actorId}
                            ar={lang === 'ar'}
                            onOpen={openProfile}
                          />
                        )}
                        {view === 'board' && (
                          <RecruitmentBoard
                            key={term}
                            initial={boardPosition}
                            remember={setBoardPosition}
                            workspaceSlug={workspaceSlug}
                            actorId={actorId}
                            ar={lang === 'ar'}
                            search={term}
                            stageLabels={stageLabels}
                            onMoved={async () => {
                              await refreshOverview()
                              await queryClient.invalidateQueries({
                                queryKey: ['recruitment-today']
                              })
                              await queryClient.invalidateQueries({
                                queryKey: ['recruitment-browser']
                              })
                              await queryClient.invalidateQueries({
                                queryKey: ['candidate-profile']
                              })
                            }}
                            onOpen={openProfile}
                          />
                        )}
                        {view === 'list' && (
                          <>
                            <div className="mb-4 flex flex-wrap gap-2">
                              {(
                                [
                                  'all',
                                  'today',
                                  'evaluation',
                                  'overdue',
                                  'due',
                                  'new',
                                  'stale',
                                  'screening',
                                  'shortlisted',
                                  'interview',
                                  'offer',
                                  'hired',
                                  'rejected',
                                  'withdrawn'
                                ] as const
                              ).map((stage) => (
                                <Button
                                  key={stage}
                                  type="button"
                                  aria-pressed={candidateStage === stage}
                                  onClick={() => {
                                    setPage(0)
                                    setCandidateStage(stage)
                                  }}
                                  className={cn(
                                    'max-w-full whitespace-normal rounded-full border px-3 py-1.5 text-xs font-medium',
                                    candidateStage === stage
                                      ? 'border-primary bg-primary/10 text-primary-ink'
                                      : 'border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                                  )}
                                >
                                  {candidateStageLabels[stage]}
                                </Button>
                              ))}
                            </div>
                            {filteredApplications.length ? (
                              <div className="grid gap-3">
                                {filteredApplications.map((app) => (
                                  <article
                                    key={app.id}
                                    className="flex min-w-0 flex-wrap items-center justify-between gap-4 wrap-anywhere border-b border-border/70 p-3 last:border-b-0 sm:p-4"
                                  >
                                    <div className="flex min-w-0 items-center gap-3">
                                      <div
                                        aria-hidden
                                        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-semibold text-primary-ink"
                                      >
                                        {app.full_name.trim().slice(0, 1).toUpperCase()}
                                      </div>
                                      <div className="min-w-0">
                                        <h2 className="font-semibold">
                                          <Button
                                            type="button"
                                            variant="link"
                                            className="h-auto whitespace-normal p-0 text-start text-base font-semibold text-foreground"
                                            aria-label={t.openProfile(app.full_name)}
                                            data-profile-trigger={app.id}
                                            onClick={() => openProfile(app.id)}
                                          >
                                            <bdi>{app.full_name}</bdi>
                                          </Button>
                                        </h2>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                          <bdi>{app.job_title}</bdi>
                                        </p>
                                        <p
                                          dir="ltr"
                                          className="mt-1 text-start text-xs text-muted-foreground"
                                        >
                                          {app.phone || app.email}
                                        </p>
                                        <FollowUpLine app={app} ar={lang === 'ar'} />
                                      </div>
                                    </div>
                                    <div className="grid w-full min-w-0 gap-2 sm:flex sm:w-auto sm:items-center">
                                      <Label
                                        className="text-xs text-muted-foreground"
                                        htmlFor={`stage-${app.id}`}
                                      >
                                        {t.stage}
                                      </Label>
                                      <select
                                        name="application-stage"
                                        dir={lang === 'ar' ? 'rtl' : 'ltr'}
                                        id={`stage-${app.id}`}
                                        disabled={busy}
                                        value={app.stage}
                                        className={cn(field, 'min-w-0 sm:w-44')}
                                        // Stays on the current stage until the
                                        // move is saved.
                                        onChange={(e) =>
                                          stageMove.requestMove(app, e.target.value)
                                        }
                                      >
                                        {stages.map((stage) => (
                                          <option value={stage} key={stage}>
                                            {t[stage]}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="w-full border-t border-border/60 pt-3">
                                      <Button
                                        type="button"
                                        variant="link"
                                        className="px-0 text-xs font-medium"
                                        aria-expanded={openHistoryId === app.id}
                                        onClick={() => {
                                          void toggleHistory(app.id)
                                        }}
                                      >
                                        {lang === 'ar'
                                          ? 'عرض سجل المراحل'
                                          : 'View stage history'}
                                      </Button>
                                      {openHistoryId === app.id && (
                                        <section
                                          className="mt-3 space-y-2 rounded-xl bg-muted/50 p-3 text-xs"
                                          aria-label={
                                            lang === 'ar'
                                              ? 'سجل مراحل المرشح'
                                              : 'Candidate stage history'
                                          }
                                        >
                                          {historyLoadingId === app.id && (
                                            <p>{historyLoadingText}</p>
                                          )}
                                          {historyLoadingId !== app.id &&
                                            (historyItems[app.id]?.length ? (
                                              historyItems[app.id]?.map((event) => (
                                                <div
                                                  key={event.id}
                                                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 py-2 last:border-0"
                                                >
                                                  <span className="font-medium">
                                                    {stageLabels.get(event.to_stage) ??
                                                      event.to_stage}
                                                  </span>
                                                  <span className="text-muted-foreground">
                                                    {
                                                      historyActorLabels[
                                                        event.changed_by_team
                                                          ? 'team'
                                                          : 'system'
                                                      ]
                                                    }
                                                    {' · '}
                                                    {(lang === 'ar'
                                                      ? historyDateAr
                                                      : historyDateEn
                                                    ).format(
                                                      new Date(event.created_at)
                                                    )}
                                                  </span>
                                                  <StageEventNote
                                                    reason={event.reason}
                                                    note={event.note}
                                                    dueOn={event.due_on}
                                                    ar={lang === 'ar'}
                                                  />
                                                </div>
                                              ))
                                            ) : (
                                              <p>{historyEmptyText}</p>
                                            ))}
                                        </section>
                                      )}
                                    </div>
                                    <RecruitmentCv
                                      workspaceSlug={workspaceSlug}
                                      applicationId={app.id}
                                      ar={lang === 'ar'}
                                    />
                                    <HiringPanel
                                      email={app.email}
                                      key={workspaceSlug + app.id}
                                      workspaceSlug={workspaceSlug}
                                      applicationId={app.id}
                                      ar={lang === 'ar'}
                                      actorId={actorId}
                                      jobId={app.job_id}
                                      stage={app.stage}
                                    />
                                  </article>
                                ))}
                              </div>
                            ) : (
                              <EmptyState
                                title={
                                  data.applications.length === 0
                                    ? t.emptyCandidates
                                    : t.noMatches
                                }
                                description={
                                  data.applications.length === 0
                                    ? t.emptyCandidatesBody
                                    : ''
                                }
                                icon={FileUserIcon}
                                action={
                                  data.applications.length === 0 && data.jobs.length
                                    ? {
                                        label: t.addCandidate,
                                        onClick: () => openDialog('candidate')
                                      }
                                    : undefined
                                }
                              />
                            )}
                          </>
                        )}
                      </div>
                    )))}
                {listing && (page > 0 || hasMore) && (
                  <nav
                    className="flex items-center justify-center gap-4 py-4"
                    aria-label={lang === 'ar' ? 'الصفحات' : 'Pages'}
                  >
                    <Button disabled={!page} onClick={() => setPage(page - 1)}>
                      {lang === 'ar' ? 'السابق' : 'Previous'}
                    </Button>
                    <span aria-live="polite">{page + 1}</span>
                    <Button disabled={!hasMore} onClick={() => setPage(page + 1)}>
                      {lang === 'ar' ? 'التالي' : 'Next'}
                    </Button>
                  </nav>
                )}
              </>
            )}
          </div>
        )}
        {jobsTab && !jobId && !today && !approvalsRequested && (
          <Requisitions
            workspaceSlug={workspaceSlug}
            actorId={actorId}
            ar={lang === 'ar'}
            onJobCreated={async (id) => {
              await refreshOverview()
              showJob(id)
            }}
            onOpenJob={showJob}
          />
        )}
        {jobsTab && !jobId && !today && !approvalsRequested && (
          <RecruitmentReport
            workspaceSlug={workspaceSlug}
            actorId={actorId}
            admin={data.viewer.role !== 'member'}
            ar={lang === 'ar'}
          />
        )}
        <CandidateProfile
          workspaceSlug={workspaceSlug}
          applicationId={profileId}
          actorId={actorId}
          ar={lang === 'ar'}
          onClose={closeProfile}
          siblings={profileSiblings}
          onNavigate={setProfileId}
        />
        {stageMove.dialog}
        {data.viewer.role !== 'member' && (
          <>
            {(!today || hiresOpen) && (
              <PendingHires
                workspaceSlug={workspaceSlug}
                ar={lang === 'ar'}
                open={hiresOpen || approvalsRequested}
                onOpenChange={changeHiresOpen}
                request={hiresRequest}
              />
            )}
            {jobsTab && !jobId && !today && !approvalsRequested && (
              <>
                <RecruitmentPlan
                  workspaceSlug={workspaceSlug}
                  actorId={actorId}
                  ar={lang === 'ar'}
                />
                {/* Intake settings and recruitment roles live in Settings & team (2D.7). */}
                <section
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
                  aria-labelledby="apply-settings-title"
                >
                  <div className="grid min-w-0 gap-1">
                    <h2 id="apply-settings-title" className="text-base font-semibold">
                      {t.settingsMoved}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {t.settingsMovedBody}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to="/workspaces/$workspaceSlug/settings"
                      params={{ workspaceSlug }}
                      search={{ tab: 'recruitment' }}
                      className={buttonVariants({ variant: 'outline' })}
                    >
                      {t.privacyTitle}
                    </Link>
                    <Link
                      to="/workspaces/$workspaceSlug/settings"
                      params={{ workspaceSlug }}
                      search={{ tab: 'roles' }}
                      className={buttonVariants({ variant: 'outline' })}
                    >
                      {t.rolesTitle}
                    </Link>
                  </div>
                </section>
              </>
            )}
          </>
        )}
        <p className="text-center text-xs text-muted-foreground">{t.warning}</p>
      </section>

      {dialog && (
        <dialog
          ref={modalRef}
          aria-labelledby="ats-dialog-title"
          onCancel={(event) => {
            event.preventDefault()
            if (!busy) {
              closeDialog()
            }
          }}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          lang={lang}
          className="fixed inset-0 z-50 m-auto max-h-dvh w-full max-w-xl overflow-y-auto overscroll-contain rounded-2xl bg-card p-5 text-foreground backdrop:bg-black/70 sm:p-7"
        >
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <h2 id="ats-dialog-title" className="text-xl font-semibold">
                {modalTitles[dialog]}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {dialog === 'job' ? t.jobHint : t.candidateHint}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="rounded-lg p-2 hover:bg-muted"
              disabled={busy}
              onClick={closeDialog}
            >
              <XIcon className="size-5" />
            </Button>
          </div>
          {error && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          {dialog === 'job' ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                void act(async () => {
                  if (editingJobId) {
                    await editRecruitmentJobServerFn({
                      data: { workspaceSlug, jobId: editingJobId, ...job }
                    })
                  } else {
                    const created = await createRecruitmentJobServerFn({
                      data: { workspaceSlug, ...job }
                    })
                    showJob(created.id)
                  }
                }, true)
              }}
            >
              {!editingJobId && (templates.data?.templates.length ?? 0) > 0 && (
                <Label className="block">
                  <span className={fieldLabel}>
                    {lang === 'ar' ? 'ابدأ من قالب' : 'Start from a template'}
                  </span>
                  <select
                    name="job-template"
                    className={field}
                    defaultValue=""
                    onChange={(e) => {
                      const template = templates.data?.templates.find(
                        (item) => item.id === e.target.value
                      )
                      if (template) {
                        setJob({
                          title: template.title,
                          department: template.department,
                          location: template.location,
                          employmentType: template.employment_type,
                          description: template.description
                        })
                      }
                    }}
                  >
                    <option value="">
                      {lang === 'ar' ? 'بدون قالب' : 'No template'}
                    </option>
                    {templates.data?.templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name}
                      </option>
                    ))}
                  </select>
                </Label>
              )}
              <Label className="block">
                <span className={fieldLabel}>{t.jobTitle} *</span>
                <Input
                  name="job-title"
                  dir={job.title ? 'auto' : undefined}
                  data-autofocus
                  required
                  minLength={3}
                  maxLength={150}
                  className={field}
                  value={job.title}
                  onChange={(e) => setJob({ ...job, title: e.target.value })}
                  placeholder={
                    lang === 'ar'
                      ? 'مثال: أخصائي مبيعات عقارية'
                      : 'e.g. Real Estate Sales Specialist'
                  }
                />
              </Label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Label className="block">
                  <span className={fieldLabel}>{t.department}</span>
                  <Input
                    name="job-department"
                    maxLength={100}
                    className={field}
                    value={job.department}
                    onChange={(e) => setJob({ ...job, department: e.target.value })}
                  />
                </Label>
                <Label className="block">
                  <span className={fieldLabel}>{t.location}</span>
                  <Input
                    name="job-location"
                    maxLength={100}
                    className={field}
                    value={job.location}
                    onChange={(e) => setJob({ ...job, location: e.target.value })}
                    placeholder={
                      lang === 'ar' ? 'جدة، السعودية' : 'Jeddah, Saudi Arabia'
                    }
                  />
                </Label>
              </div>
              <Label className="block">
                <span className={fieldLabel}>{t.employment}</span>
                <select
                  name="employment-type"
                  className={field}
                  value={job.employmentType}
                  onChange={(e) => setJob({ ...job, employmentType: e.target.value })}
                >
                  <option value="full_time">{t.fullTime}</option>
                  <option value="part_time">{t.partTime}</option>
                  <option value="contract">{t.contract}</option>
                  <option value="internship">{t.internship}</option>
                </select>
              </Label>
              <Label className="block">
                <span className={fieldLabel}>{t.description}</span>
                <Textarea
                  name="job-description"
                  dir="auto"
                  maxLength={10_000}
                  rows={4}
                  className={cn(field, 'resize-y py-3')}
                  value={job.description}
                  onChange={(e) => setJob({ ...job, description: e.target.value })}
                />
              </Label>
              <div className="flex flex-wrap justify-end gap-2 pt-3">
                <Button
                  type="button"
                  className={pill}
                  disabled={busy}
                  onClick={closeDialog}
                >
                  {t.cancel}
                </Button>
                <Button
                  type="submit"
                  className={primary}
                  disabled={busy || !job.title.trim()}
                >
                  {editingJobId ? t.saveChanges : t.saveJob}{' '}
                  <ArrowUpRightIcon className="size-4" />
                </Button>
              </div>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                void act(
                  () =>
                    addRecruitmentCandidateServerFn({
                      data: { workspaceSlug, ...candidate }
                    }),
                  true,
                  (result) => (result.alreadyExists ? t.alreadyExists : t.saved)
                )
              }}
            >
              <Label className="block">
                <span className={fieldLabel}>{t.name} *</span>
                <Input
                  name="candidate-name"
                  dir="auto"
                  required
                  minLength={2}
                  maxLength={150}
                  data-autofocus
                  className={field}
                  value={candidate.fullName}
                  onChange={(e) =>
                    setCandidate({ ...candidate, fullName: e.target.value })
                  }
                />
              </Label>
              <Label className="block">
                <span className={fieldLabel}>{t.job} *</span>
                <select
                  name="candidate-job"
                  required
                  className={field}
                  value={candidate.jobId}
                  onChange={(e) =>
                    setCandidate({ ...candidate, jobId: e.target.value })
                  }
                >
                  <option value="">{t.chooseJob}</option>
                  {[
                    ...new Map(
                      [...data.jobs, ...filteredJobs].map(
                        (item) => [item.id, item] as const
                      )
                    ).values()
                  ].map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </Label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Label className="block">
                  <span className={fieldLabel}>{t.phone}</span>
                  <Input
                    name="candidate-phone"
                    type="tel"
                    dir="ltr"
                    maxLength={40}
                    className={field}
                    value={candidate.phone}
                    onChange={(e) =>
                      setCandidate({ ...candidate, phone: e.target.value })
                    }
                    placeholder="+20 10…"
                  />
                </Label>
                <Label className="block">
                  <span className={fieldLabel}>{t.email}</span>
                  <Input
                    name="candidate-email"
                    type="email"
                    dir="ltr"
                    maxLength={250}
                    className={field}
                    value={candidate.email}
                    onChange={(e) =>
                      setCandidate({ ...candidate, email: e.target.value })
                    }
                    placeholder="name@example.com"
                  />
                </Label>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-3">
                <Button
                  type="button"
                  className={pill}
                  disabled={busy}
                  onClick={closeDialog}
                >
                  {t.cancel}
                </Button>
                <Button
                  type="submit"
                  className={primary}
                  disabled={
                    busy ||
                    !candidate.fullName.trim() ||
                    !candidate.jobId ||
                    !(candidate.phone.trim() || candidate.email.trim())
                  }
                >
                  {t.saveCandidate} <ArrowUpRightIcon className="size-4" />
                </Button>
              </div>
            </form>
          )}
        </dialog>
      )}
    </WorkspaceShell>
  )
}

function EmptyState({
  title,
  description,
  icon: Icon,
  action
}: {
  title: string
  description: string
  icon: typeof BriefcaseBusinessIcon
  action?: { label: string; onClick: () => void } | undefined
}) {
  return (
    <div className="flex min-h-60 flex-col items-center justify-center gap-3 px-4 text-center">
      <div className="rounded-2xl bg-muted p-4">
        <Icon className="size-7 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      {description && (
        <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      )}
      {action && (
        <Button type="button" className={primary} onClick={action.onClick}>
          <CirclePlusIcon className="size-4" />
          {action.label}
        </Button>
      )}
    </div>
  )
}
