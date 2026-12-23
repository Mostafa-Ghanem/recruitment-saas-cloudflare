import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { reportCsv } from '@/lib/candidate-import'
import { asksUser, isReady, reasonFor, type ImportLine } from './candidate-import-lines'
import { importField, type ImportWords } from './candidate-import-words'

const STEP = 25

/** The checked rows: what will be added, what needs a decision, what will not. */
export function CandidateImportReview({
  lines,
  busy,
  t,
  onChoice
}: {
  lines: ReadonlyArray<ImportLine>
  busy: boolean
  t: ImportWords
  onChoice: (row: number, choice: string) => void
}) {
  const [shown, setShown] = useState({ review: STEP, problems: STEP })
  const review = lines.filter(asksUser)
  const ready = lines.filter(isReady)
  const added = lines.filter((line) => line.status.kind === 'added')
  const problems = lines.flatMap((line) => {
    const reason = reasonFor(line, t)
    return reason === null ? [] : [{ line, reason }]
  })
  // Rows still waiting for a decision are listed with their choice instead.
  const refused = problems.filter(({ line }) => !asksUser(line))
  const undecided = review.filter(
    (line) => line.status.kind === 'review' && line.choice === ''
  ).length
  const counts = [
    ['ready', t.ready, ready.length],
    ['review', t.review, undecided],
    ['problem', t.problem, refused.length],
    ['added', t.added, added.length]
  ] as const

  function download() {
    const csv = reportCsv([
      [t.row, t.fullName, t.reason],
      ...problems.map(({ line, reason }) => [String(line.row), line.fullName, reason])
    ])
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = t.reportFile
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return (
    <div className="space-y-5">
      <dl
        aria-label={t.summary}
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4"
      >
        {counts.map(([key, label, count]) => (
          <div key={key} data-import-count={key} className="bg-card p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      {review.length > 0 && (
        <section aria-label={t.reviewTitle}>
          <h3 className="text-sm font-semibold">{t.reviewTitle}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t.reviewHint}</p>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {review.slice(0, shown.review).map((line) => (
              <li
                key={line.row}
                data-import-row={line.row}
                className="grid gap-2 py-3 sm:grid-cols-2 sm:items-center"
              >
                <div className="min-w-0 text-sm">
                  <LineTitle line={line} t={t} />
                  <p className="text-xs text-muted-foreground">
                    {line.status.kind === 'existing' ? t.otherName : t.sharedPhone}
                  </p>
                </div>
                <Choice line={line} busy={busy} t={t} onChoice={onChoice} />
              </li>
            ))}
          </ul>
          <More
            hidden={review.length <= shown.review}
            t={t}
            onClick={() => setShown({ ...shown, review: shown.review + STEP })}
          />
        </section>
      )}
      {refused.length > 0 && (
        <section aria-label={t.problemsTitle}>
          <h3 className="text-sm font-semibold">{t.problemsTitle}</h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {refused.slice(0, shown.problems).map(({ line, reason }) => (
              <li
                key={line.row}
                data-import-row={line.row}
                className="min-w-0 py-2 text-sm"
              >
                <LineTitle line={line} t={t} />
                <p className="text-xs text-destructive">{reason}</p>
              </li>
            ))}
          </ul>
          <More
            hidden={refused.length <= shown.problems}
            t={t}
            onClick={() => setShown({ ...shown, problems: shown.problems + STEP })}
          />
        </section>
      )}
      {problems.length > 0 && (
        <Button type="button" variant="outline" disabled={busy} onClick={download}>
          {t.report}
        </Button>
      )}
      {ready.length > 0 && (
        <section aria-label={t.readyTitle}>
          <h3 className="text-sm font-semibold">{t.readyTitle}</h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {ready.slice(0, 5).map((line) => (
              <li key={line.row} className="min-w-0 py-2 text-sm">
                <LineTitle line={line} t={t} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function LineTitle({ line, t }: { line: ImportLine; t: ImportWords }) {
  return (
    <div className="wrap-anywhere">
      <span className="text-xs text-muted-foreground">
        {t.row} {line.row}
      </span>{' '}
      <bdi className="font-medium">{line.fullName}</bdi>{' '}
      <bdi dir="ltr" className="text-xs text-muted-foreground">
        {[line.phone, line.email].filter(Boolean).join(' · ')}
      </bdi>
    </div>
  )
}

function Choice({
  line,
  busy,
  t,
  onChoice
}: {
  line: ImportLine
  busy: boolean
  t: ImportWords
  onChoice: (row: number, choice: string) => void
}) {
  const matched = line.status.kind === 'existing'
  return (
    <select
      name="import-decision"
      aria-label={`${t.decision} ${line.row}`}
      className={importField}
      disabled={busy}
      value={line.choice}
      onChange={(event) => onChoice(line.row, event.target.value)}
    >
      {matched ? (
        <option value="">{t.same(line.matches[0]?.fullName ?? '')}</option>
      ) : (
        <>
          <option value="">{t.undecided}</option>
          <option value="new">{t.newPerson}</option>
          {line.matches.map((match) => (
            <option key={match.id} value={`same:${match.id}`}>
              {t.same(match.fullName)}
              {match.email && ` · ${match.email}`}
              {match.applied && ` (${t.alreadyApplied})`}
            </option>
          ))}
          {line.peers.slice(0, 20).map((peer) => (
            <option key={peer.row} value={`row:${peer.row}`}>
              {t.sameRow(peer.row, peer.fullName)}
            </option>
          ))}
        </>
      )}
      <option value="skip">{t.skip}</option>
    </select>
  )
}

function More({
  hidden,
  t,
  onClick
}: {
  hidden: boolean
  t: ImportWords
  onClick: () => void
}) {
  return hidden ? null : (
    <Button type="button" variant="ghost" onClick={onClick}>
      {t.more}
    </Button>
  )
}
