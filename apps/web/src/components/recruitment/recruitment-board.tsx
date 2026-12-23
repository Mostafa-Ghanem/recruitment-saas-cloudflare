import { useQueries, useQueryClient } from '@tanstack/react-query'
import { ChevronLeftIcon, ChevronRightIcon, EllipsisIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  moveRecruitmentApplicationServerFn,
  type RecruitmentApplication,
  type StageAction
} from '@/lib/server/recruitment'
import { loadRecruitmentBoardColumnServerFn } from '@/lib/server/recruitment-board'
import { type ProfileSibling } from './candidate-profile'
import { useStageMove, type MoveOutcome } from './use-stage-move'

const BOARD_STAGES = [
  'new',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn'
] as const

export type BoardPosition = {
  search: string
  pages: Record<string, number>
  left: number
  tops: Record<string, number>
}
type Pending = { app: RecruitmentApplication; from: string; to: string }

const copy = {
  ar: {
    board: 'لوحة المراحل',
    loading: 'جارٍ التحميل…',
    failed: 'تعذر تحميل العمود.',
    retry: 'إعادة المحاولة',
    empty: 'لا مرشحين هنا.',
    move: 'نقل',
    moveTo: 'انقل إلى',
    previous: 'السابق',
    next: 'التالي',
    moved: (name: string, stage: string) => `نُقل ${name} إلى ${stage}.`,
    conflict: (name: string) =>
      `لم يُنقل ${name}: غيّر عضو آخر مرحلته قبلك. عرضنا المرحلة الحالية.`,
    error: (name: string) => `لم يُنقل ${name}: تعذر الحفظ. أعدناه إلى مكانه.`,
    open: (name: string) => `افتح ملف ${name}`
  },
  en: {
    board: 'Stage board',
    loading: 'Loading…',
    failed: 'Could not load this column.',
    retry: 'Retry',
    empty: 'No candidates here.',
    move: 'Move',
    moveTo: 'Move to',
    previous: 'Previous',
    next: 'Next',
    moved: (name: string, stage: string) => `Moved ${name} to ${stage}.`,
    conflict: (name: string) =>
      `${name} was not moved: someone else changed the stage first. Showing the current stage.`,
    error: (name: string) =>
      `${name} was not moved: the change could not be saved. The card is back in place.`,
    open: (name: string) => `Open ${name}'s profile`
  }
}

/**
 * Stage columns beside the list. Each column pages on its own, the search is
 * shared with the list, and a move names the stage the viewer saw so a newer
 * change by someone else is never overwritten.
 */
export function RecruitmentBoard({
  initial,
  remember,
  workspaceSlug,
  actorId,
  ar,
  search,
  stageLabels,
  onMoved,
  onOpen
}: {
  initial: BoardPosition
  remember: (position: BoardPosition) => void
  workspaceSlug: string
  actorId: string
  ar: boolean
  search: string
  stageLabels: Map<string, string>
  onMoved: () => Promise<void>
  onOpen?: (applicationId: string, siblings: ReadonlyArray<ProfileSibling>) => void
}) {
  const t = ar ? copy.ar : copy.en
  const {
    stripRef,
    selected,
    setSelected,
    trackStrip,
    restoreColumn,
    saveColumn,
    pages,
    setPages
  } = useBoardPosition(initial, remember, search)
  const { pending, message, requestMove, stageDialog } = useBoardMoves({
    workspaceSlug,
    actorId,
    ar,
    stageLabels,
    onMoved
  })
  const dragging = useRef<RecruitmentApplication | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // Snap points pull the strip back while it auto-scrolls, so a drag turns
  // them off until the card is dropped.
  const [dragActive, setDragActive] = useState(false)
  const { startEdgeScroll, stopEdgeScroll } = useEdgeScroll()
  const columns = useQueries({
    queries: BOARD_STAGES.map((stage) => ({
      queryKey: [
        'recruitment-board',
        actorId,
        workspaceSlug,
        stage,
        search,
        pages[stage] ?? 0
      ],
      retry: false,
      queryFn: () =>
        loadRecruitmentBoardColumnServerFn({
          data: { workspaceSlug, stage, search, page: pages[stage] ?? 0 }
        })
    }))
  })
  const moving = Object.values(pending)

  return (
    <div className="space-y-3">
      <StagePicker
        selected={selected}
        ar={ar}
        stageLabels={stageLabels}
        onSelect={(stage) => {
          setSelected(stage)
          stripRef.current
            ?.querySelector(`[data-stage="${stage}"]`)
            ?.scrollIntoView({ block: 'nearest', inline: 'start' })
        }}
      />
      <p
        role={message?.failed ? 'alert' : 'status'}
        className={cn(
          message ? 'min-h-5 text-sm' : 'sr-only',
          message?.failed ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        {message?.text}
      </p>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- edge scrolling only serves pointer drags; the Move menu reaches every column without scrolling */}
      <ul
        ref={stripRef}
        onScroll={(event) => trackStrip(event.currentTarget, ar)}
        aria-label={t.board}
        onDragOver={(event) => {
          if (!dragging.current) {
            return
          }
          // Gaps between columns keep the drag alive; a drop there is ignored.
          event.preventDefault()
          startEdgeScroll(event.currentTarget, event.clientX)
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget
          if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
            stopEdgeScroll()
          }
        }}
        className={cn(
          'relative flex h-recruitment-board gap-3 overflow-x-auto pb-3',
          !dragActive && 'snap-x snap-mandatory'
        )}
      >
        {BOARD_STAGES.map((stage, index) => {
          const query = columns[index]
          const page = pages[stage] ?? 0
          const incoming = moving.filter((item) => item.to === stage)
          const outgoing = new Set(
            moving.flatMap((item) => (item.from === stage ? [item.app.id] : []))
          )
          const rows = [
            ...incoming.map((item) => ({ ...item.app, stage })),
            ...(query?.data?.rows ?? []).filter((row) => !outgoing.has(row.id))
          ]
          const total =
            query?.data === undefined
              ? null
              : query.data.total - outgoing.size + incoming.length
          const label = stageLabels.get(stage) ?? stage
          return (
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dropping is a pointer shortcut; each card's Move menu is the keyboard and touch path
            <li
              key={stage}
              data-stage={stage}
              aria-labelledby={`board-${stage}`}
              aria-busy={query?.isFetching}
              onDragOver={(event) => {
                if (dragging.current && dragging.current.stage !== stage) {
                  event.preventDefault()
                  setOver(stage)
                }
              }}
              onDragLeave={() =>
                setOver((current) => (current === stage ? null : current))
              }
              onDrop={(event) => {
                event.preventDefault()
                stopEdgeScroll()
                setOver(null)
                if (dragging.current) {
                  requestMove(dragging.current, stage)
                }
                dragging.current = null
              }}
              className={cn(
                'relative flex w-full shrink-0 snap-start flex-col rounded-xl border border-border bg-muted/30 sm:w-72',
                over === stage && 'border-primary bg-primary/5'
              )}
            >
              <h3
                id={`board-${stage}`}
                className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-sm font-semibold"
              >
                <span>{label}</span>
                {total !== null && (
                  <span className="rounded-full bg-background px-2 text-xs tabular-nums text-muted-foreground">
                    {applicationCount(total, ar)}
                  </span>
                )}
              </h3>
              <div
                key={page}
                ref={(node) => {
                  if (node && query?.data) {
                    restoreColumn(stage + page, node)
                  }
                }}
                onScroll={(event) =>
                  saveColumn(stage + page, event.currentTarget.scrollTop)
                }
                className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2"
              >
                {query?.isPending && (
                  <>
                    <span className="sr-only">{t.loading}</span>
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </>
                )}
                {query?.isError && (
                  <div role="alert" className="space-y-2 p-2 text-sm text-destructive">
                    <p>{t.failed}</p>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void query.refetch()}
                    >
                      {t.retry}
                    </Button>
                  </div>
                )}
                {query?.isSuccess && rows.length === 0 && (
                  <p className="p-2 text-xs text-muted-foreground">{t.empty}</p>
                )}
                {rows.length > 0 && (
                  <ul className="space-y-2">
                    {rows.map((app) => (
                      <BoardCard
                        key={app.id}
                        app={app}
                        stage={stage}
                        busy={Boolean(pending[app.id])}
                        t={t}
                        stageLabels={stageLabels}
                        onOpen={
                          onOpen &&
                          ((id) =>
                            onOpen(
                              id,
                              rows.map((row) => ({ id: row.id, name: row.full_name }))
                            ))
                        }
                        onMove={(target) => requestMove(app, target)}
                        onDragStart={() => {
                          dragging.current = app
                          setDragActive(true)
                        }}
                        onDragEnd={() => {
                          stopEdgeScroll()
                          dragging.current = null
                          setDragActive(false)
                          setOver(null)
                        }}
                      />
                    ))}
                  </ul>
                )}
              </div>
              {(page > 0 || query?.data?.more) && (
                <ColumnPages
                  page={page}
                  more={Boolean(query?.data?.more)}
                  label={label}
                  ar={ar}
                  change={(next) =>
                    setPages((previous) => ({ ...previous, [stage]: next }))
                  }
                />
              )}
            </li>
          )
        })}
      </ul>
      {stageDialog}
    </div>
  )
}

/**
 * Stage moves from the board: optimistic cards, the announced outcome, and the
 * target stage's own action before the card moves (3C).
 */
function useBoardMoves({
  workspaceSlug,
  actorId,
  ar,
  stageLabels,
  onMoved
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
  stageLabels: Map<string, string>
  onMoved: () => Promise<void>
}) {
  const t = ar ? copy.ar : copy.en
  const queryClient = useQueryClient()
  const [pending, setPending] = useState<Record<string, Pending>>({})
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
  const stageMove = useStageMove<RecruitmentApplication>({
    workspaceSlug,
    ar,
    describe: (app) => ({
      applicationId: app.id,
      name: app.full_name,
      jobTitle: app.job_title
    }),
    move
  })

  function requestMove(app: RecruitmentApplication, to: string) {
    if (app.stage !== to && !pending[app.id]) {
      stageMove.requestMove(app, to)
    }
  }

  async function move(
    app: RecruitmentApplication,
    to: string,
    action?: StageAction
  ): Promise<MoveOutcome> {
    const from = app.stage
    setMessage(null)
    setPending((previous) => ({ ...previous, [app.id]: { app, from, to } }))
    let text = t.moved(app.full_name, stageLabels.get(to) ?? to)
    let failed = false
    let conflict = false
    let busy = false
    // oxlint-disable-next-line effect/noTryCatch -- UI event boundary: a failed save returns the card and is announced
    try {
      const result = await moveRecruitmentApplicationServerFn({
        data: {
          workspaceSlug,
          applicationId: app.id,
          stage: to,
          expectedStage: from,
          ...(action && { action })
        }
      })
      if (!result.ok) {
        failed = true
        busy = result.reason === 'busy'
        conflict = !busy
        text = busy ? t.error(app.full_name) : t.conflict(app.full_name)
      }
    } catch {
      failed = true
      text = t.error(app.full_name)
    }
    function settle() {
      setPending((previous) =>
        Object.fromEntries(Object.entries(previous).filter(([id]) => id !== app.id))
      )
    }
    // Announce at once. A failed card returns immediately; a moved card stays
    // in its new column until both columns have reloaded.
    setMessage({ text, failed })
    if (failed) {
      settle()
    }
    // A conflict means the card's real stage is unknown here: reload every column.
    await queryClient.invalidateQueries({
      queryKey: ['recruitment-board', actorId, workspaceSlug],
      predicate: (query) =>
        conflict || query.queryKey[3] === from || query.queryKey[3] === to
    })
    if (!failed) {
      settle()
      await onMoved()
      return 'moved'
    }
    if (busy) {
      return 'busy'
    }
    return conflict ? 'conflict' : 'failed'
  }

  return { pending, message, requestMove, stageDialog: stageMove.dialog }
}

/**
 * Scrolls the column strip one frame's step while a dragged card is held near
 * either edge, so columns that start off-screen can be reached with the
 * pointer. The closer to the edge, the faster. Physical left and right hold in
 * RTL too. Returns whether the pointer is still in an edge zone.
 */
function scrollNearEdge(strip: HTMLElement, x: number) {
  const box = strip.getBoundingClientRect()
  const zone = Math.min(96, box.width / 4)
  const fromStart = x - box.left
  const fromEnd = box.right - x
  function speed(distance: number) {
    return Math.ceil(((zone - distance) / zone) * 16)
  }
  if (fromStart < zone) {
    strip.scrollBy({ left: -speed(Math.max(fromStart, 0)) })
    return true
  }
  if (fromEnd < zone) {
    strip.scrollBy({ left: speed(Math.max(fromEnd, 0)) })
    return true
  }
  return false
}

function useEdgeScroll() {
  // Where a held card last hovered the strip. Browsers send dragover only
  // every few hundred milliseconds while the pointer rests, so a frame loop
  // keeps the strip moving between them.
  const edge = useRef<{ strip: HTMLElement; x: number } | null>(null)
  const frame = useRef(0)
  function stopEdgeScroll() {
    edge.current = null
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }
  function edgeScroll() {
    const current = edge.current
    if (!current || !scrollNearEdge(current.strip, current.x)) {
      frame.current = 0
      return
    }
    frame.current = requestAnimationFrame(edgeScroll)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function startEdgeScroll(strip: HTMLElement, x: number) {
    edge.current = { strip, x }
    if (!frame.current) {
      frame.current = requestAnimationFrame(edgeScroll)
    }
  }
  return { startEdgeScroll, stopEdgeScroll }
}
function useBoardPosition(
  initial: BoardPosition,
  remember: (position: BoardPosition) => void,
  search: string
) {
  const stripRef = useRef<HTMLUListElement>(null)
  const [selected, setSelected] = useState<string>('new')

  const position = useRef<BoardPosition>(
    initial.search === search
      ? { ...initial, tops: { ...initial.tops } }
      : { search, pages: {}, left: 0, tops: {} }
  )
  const [pages, setPages] = useState<Record<string, number>>(() =>
    initial.search === search ? initial.pages : {}
  )
  useEffect(() => {
    const strip = stripRef.current
    const saved = position.current
    if (strip) {
      strip.scrollLeft = saved.left
    }
    return () => remember({ ...saved, tops: { ...saved.tops } })
  }, [remember])
  useEffect(() => {
    position.current.pages = pages
  }, [pages])
  function trackStrip(strip: HTMLUListElement, ar: boolean) {
    position.current.left = strip.scrollLeft
    const edgeX = ar ? 'right' : 'left'
    const start = strip.getBoundingClientRect()[edgeX]
    const nearest = [...strip.children].find(
      (child) => Math.abs(child.getBoundingClientRect()[edgeX] - start) < 12
    )
    const stage = nearest?.getAttribute('data-stage')
    if (stage) {
      setSelected(stage)
    }
  }
  function restoreColumn(key: string, node: HTMLDivElement) {
    node.scrollTop = position.current.tops[key] ?? 0
  }
  function saveColumn(key: string, top: number) {
    position.current.tops[key] = top
  }
  return {
    stripRef,
    selected,
    setSelected,
    trackStrip,
    restoreColumn,
    saveColumn,
    pages,
    setPages
  }
}
function StagePicker({
  selected,
  ar,
  stageLabels,
  onSelect
}: {
  selected: string
  ar: boolean
  stageLabels: Map<string, string>
  onSelect: (stage: string) => void
}) {
  return (
    <select
      data-stage-picker=""
      className="min-h-11 w-full rounded-lg border bg-field px-3 sm:hidden"
      aria-label={ar ? 'انتقل إلى المرحلة' : 'Jump to stage'}
      value={selected}
      onChange={(event) => onSelect(event.currentTarget.value)}
    >
      {BOARD_STAGES.map((stage) => (
        <option key={stage} value={stage}>
          {stageLabels.get(stage) ?? stage}
        </option>
      ))}
    </select>
  )
}
function ColumnPages({
  ar,
  page,
  label,
  more,
  change
}: {
  ar: boolean
  page: number
  label: string
  more: boolean
  change: (page: number) => void
}) {
  const t = ar ? copy.ar : copy.en
  return (
    <div className="flex items-center justify-between border-t border-border p-2">
      <Button
        type="button"
        size="xs"
        variant="ghost"
        disabled={page === 0}
        aria-label={`${t.previous}: ${label}`}
        onClick={() => change(page - 1)}
      >
        {ar ? <ChevronRightIcon /> : <ChevronLeftIcon />}
      </Button>
      <span className="text-xs tabular-nums text-muted-foreground">{page + 1}</span>
      <Button
        type="button"
        size="xs"
        variant="ghost"
        disabled={!more}
        aria-label={`${t.next}: ${label}`}
        onClick={() => change(page + 1)}
      >
        {ar ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      </Button>
    </div>
  )
}
const arabicPlurals = new Intl.PluralRules('ar')
const relativeDays = {
  ar: new Intl.RelativeTimeFormat('ar-EG'),
  en: new Intl.RelativeTimeFormat('en')
}
function applicationCount(count: number, ar: boolean) {
  if (!ar) {
    return String(count)
  }
  const n = count.toLocaleString('ar-EG')
  if (count === 1) {
    return 'طلب واحد'
  }
  if (count === 2) {
    return 'طلبان'
  }
  const form = arabicPlurals.select(count)
  const singular = form === 'many' ? 'طلبًا' : 'طلب'
  return `${n} ${form === 'few' ? 'طلبات' : singular}`
}

/** One draggable card with a Move menu for keyboard and touch. */
function BoardCard({
  app,
  stage,
  busy,
  t,
  stageLabels,
  onOpen,
  onMove,
  onDragStart,
  onDragEnd
}: {
  app: RecruitmentApplication
  stage: string
  busy: boolean
  t: (typeof copy)['en'] | (typeof copy)['ar']
  stageLabels: Map<string, string>
  onOpen: ((applicationId: string) => void) | undefined
  onMove: (stage: string) => void
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const ar = t === copy.ar
  const locale = ar ? 'ar-EG' : 'en'
  const todayLabel = ar ? 'اليوم' : 'Today'
  // oxlint-disable-next-line react/hook-use-state -- Date relative to card mount, unchanged during a drag.
  const [now] = useState(Date.now)
  const days = Math.trunc((Date.parse(app.created_at) - now) / 86_400_000)
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a pointer shortcut; the Move menu beside the name is the keyboard and touch path
    <li
      data-application={app.id}
      draggable={!busy}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', app.id)
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      className={cn(
        'flex items-start justify-between gap-2 rounded-lg border border-border bg-card p-2 text-sm wrap-anywhere',
        busy && 'opacity-60'
      )}
    >
      <div className="min-w-0">
        {onOpen ? (
          <Button
            type="button"
            variant="link"
            className="h-auto max-w-full whitespace-normal p-0 text-start font-medium text-foreground"
            aria-label={t.open(app.full_name)}
            data-profile-trigger={app.id}
            onClick={() => onOpen(app.id)}
          >
            <bdi>{app.full_name}</bdi>
          </Button>
        ) : (
          <p className="font-medium" dir="auto">
            {app.full_name}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          <bdi>{app.job_title}</bdi>
        </p>
        {Number.isFinite(days) && (
          <time className="text-xs text-muted-foreground" dateTime={app.created_at}>
            {days === 0
              ? todayLabel
              : relativeDays[ar ? 'ar' : 'en'].format(days, 'day')}
          </time>
        )}
        {app.average_score !== null && app.average_score !== undefined && (
          <p className="mt-1 text-xs text-primary-ink">
            {ar ? 'متوسط التقييم' : 'Average score'}{' '}
            <bdi dir="ltr">
              {app.average_score.toLocaleString(locale, { maximumFractionDigits: 1 })}/5
            </bdi>{' '}
            · {ar ? 'التقييمات المكتملة' : 'Completed ratings'}{' '}
            {app.score_count?.toLocaleString(locale)}
          </p>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={busy}
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`${t.move}: ${app.full_name}`}
            />
          }
        >
          <EllipsisIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuGroupLabel>{t.moveTo}</DropdownMenuGroupLabel>
            {BOARD_STAGES.filter((target) => target !== stage).map((target) => (
              <DropdownMenuItem key={target} onClick={() => onMove(target)}>
                {stageLabels.get(target) ?? target}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
