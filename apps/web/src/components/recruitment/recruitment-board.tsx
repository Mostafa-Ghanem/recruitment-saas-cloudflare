import { useQueries, useQueryClient } from '@tanstack/react-query'
import { ChevronLeftIcon, ChevronRightIcon, MoveIcon } from 'lucide-react'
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
  type RecruitmentApplication
} from '@/lib/server/recruitment'
import { loadRecruitmentBoardColumnServerFn } from '@/lib/server/recruitment-board'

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
  workspaceSlug,
  actorId,
  ar,
  search,
  stageLabels,
  onMoved,
  onOpen
}: {
  workspaceSlug: string
  actorId: string
  ar: boolean
  search: string
  stageLabels: Map<string, string>
  onMoved: () => Promise<void>
  onOpen?: (applicationId: string) => void
}) {
  const t = ar ? copy.ar : copy.en
  const queryClient = useQueryClient()
  const [pages, setPages] = useState<Record<string, number>>({})
  const [pending, setPending] = useState<Record<string, Pending>>({})
  const dragging = useRef<RecruitmentApplication | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // Snap points pull the strip back while it auto-scrolls, so a drag turns
  // them off until the card is dropped.
  const [dragActive, setDragActive] = useState(false)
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
    if (!current || !dragging.current || !scrollNearEdge(current.strip, current.x)) {
      frame.current = 0
      return
    }
    frame.current = requestAnimationFrame(edgeScroll)
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)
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

  async function move(app: RecruitmentApplication, to: string) {
    const from = app.stage
    if (from === to || pending[app.id]) {
      return
    }
    setMessage(null)
    setPending((previous) => ({ ...previous, [app.id]: { app, from, to } }))
    let text = t.moved(app.full_name, stageLabels.get(to) ?? to)
    let failed = false
    let conflict = false
    // oxlint-disable-next-line effect/noTryCatch -- UI event boundary: a failed save returns the card and is announced
    try {
      const result = await moveRecruitmentApplicationServerFn({
        data: { workspaceSlug, applicationId: app.id, stage: to, expectedStage: from }
      })
      if (!result.ok) {
        failed = true
        conflict = true
        text = t.conflict(app.full_name)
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
    }
  }

  return (
    <div className="space-y-3">
      <p
        role={message?.failed ? 'alert' : 'status'}
        className={cn(
          'min-h-5 text-sm',
          message?.failed ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        {message?.text}
      </p>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- edge scrolling only serves pointer drags; the Move menu reaches every column without scrolling */}
      <ul
        aria-label={t.board}
        onDragOver={(event) => {
          if (!dragging.current) {
            return
          }
          // Gaps between columns keep the drag alive; a drop there is ignored.
          event.preventDefault()
          edge.current = { strip: event.currentTarget, x: event.clientX }
          if (!frame.current) {
            frame.current = requestAnimationFrame(edgeScroll)
          }
        }}
        onDragLeave={(event) => {
          const next = event.relatedTarget
          if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
            stopEdgeScroll()
          }
        }}
        className={cn(
          'flex gap-3 overflow-x-auto pb-3',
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
                  void move(dragging.current, stage)
                }
                dragging.current = null
              }}
              className={cn(
                'flex w-4/5 shrink-0 snap-start flex-col rounded-xl border border-border bg-muted/30 sm:w-72',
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
                    {total}
                  </span>
                )}
              </h3>
              <div className="flex-1 space-y-2 p-2">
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
                        onOpen={onOpen}
                        onMove={(target) => void move(app, target)}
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
                <div className="flex items-center justify-between border-t border-border p-2">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={page === 0}
                    aria-label={`${t.previous}: ${label}`}
                    onClick={() =>
                      setPages((previous) => ({ ...previous, [stage]: page - 1 }))
                    }
                  >
                    {ar ? <ChevronRightIcon /> : <ChevronLeftIcon />}
                  </Button>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {page + 1}
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={!query?.data?.more}
                    aria-label={`${t.next}: ${label}`}
                    onClick={() =>
                      setPages((previous) => ({ ...previous, [stage]: page + 1 }))
                    }
                  >
                    {ar ? <ChevronLeftIcon /> : <ChevronRightIcon />}
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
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
        'flex items-start justify-between gap-2 rounded-lg border border-border bg-card p-3 text-sm wrap-anywhere',
        busy && 'opacity-60'
      )}
    >
      <div className="min-w-0">
        {onOpen ? (
          <Button
            type="button"
            variant="link"
            className="h-auto whitespace-normal p-0 text-start font-medium text-foreground"
            aria-label={t.open(app.full_name)}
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
          <MoveIcon className="size-4" />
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
