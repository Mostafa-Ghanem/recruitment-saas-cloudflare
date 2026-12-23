import { type ReactNode } from 'react'
import { funnelStages, type RecruitmentReport } from '@/lib/server/recruitment-report'
import { ReportTable } from './report-table'
import { durationText, rateText, type ReportWords } from './report-words'

const reachedStages = ['screening', 'shortlisted', 'interview', 'offer'] as const

function Part({
  name,
  title,
  hint,
  children
}: {
  name: string
  title: string
  hint: string
  children: ReactNode
}) {
  return (
    <section className="grid gap-2" data-report={name}>
      <h3 className="font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {children}
    </section>
  )
}

/** One rate with the counts behind it. */
function Rate({
  value,
  counts
}: {
  value: string
  counts: ReadonlyArray<readonly [string, number]>
}) {
  return (
    <>
      <p className="text-lg font-semibold tabular-nums">
        <bdi>{value}</bdi>
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
        {counts.map(([label, count]) => (
          <li key={label}>
            {label}: <bdi>{count}</bdi>
          </li>
        ))}
      </ul>
    </>
  )
}

function Funnel({ data, t }: { data: RecruitmentReport; t: ReportWords }) {
  const recorded = data.applications - data.unrecorded
  const steps = [
    { key: 'new', label: t.submitted, count: recorded },
    ...reachedStages.map((stage) => ({
      key: stage,
      label: t.stages[stage],
      count: data.reached[stage]
    })),
    { key: 'hired', label: t.stages.hired, count: data.hiredRecorded }
  ]
  return (
    <ol className="grid gap-2 text-sm">
      {steps.map((step) => (
        <li key={step.key} className="grid gap-1" data-step={step.key}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span>{step.label}</span>
            <bdi className="tabular-nums">{rateText(t, step.count, recorded)}</bdi>
          </div>
          {/* The same fact as the text above, drawn. */}
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${recorded ? (step.count * 100) / recorded : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  )
}

export function ReportResults({
  data,
  t
}: {
  data: RecruitmentReport
  t: ReportWords
}) {
  const { interviews, offers } = data
  const spans = [
    [t.firstAction, t.firstActionHint, data.firstAction],
    [t.timeToHire, t.timeToHireHint, data.timeToHire]
  ] as const
  return (
    <>
      <Part name="funnel" title={t.funnel} hint={t.funnelHint}>
        <Funnel data={data} t={t} />
        {data.unrecorded > 0 && (
          <p className="text-sm">
            {t.unrecorded} <bdi>{data.unrecorded}</bdi>
          </p>
        )}
        <p className="text-sm tabular-nums">
          {t.outcomes}: {t.stages.hired} <bdi>{data.hired}</bdi> · {t.rejected}{' '}
          <bdi>{data.rejected}</bdi> · {t.withdrawn} <bdi>{data.withdrawn}</bdi>
        </p>
      </Part>
      <Part name="durations" title={t.durations} hint={t.durationsHint}>
        <ReportTable
          caption={t.durations}
          columns={[t.stage, t.average, t.left, t.inside]}
          rows={funnelStages.map((stage) => {
            const time = data.stageTimes.find((item) => item.stage === stage)
            return {
              key: stage,
              cells: [
                t.stages[stage],
                durationText(t, time?.days ?? null),
                time?.finished ?? 0,
                time?.current ?? 0
              ]
            }
          })}
        />
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {spans.map(([label, hint, span]) => (
            <div key={label} className="grid gap-1">
              <dt>{label}</dt>
              <dd className="font-semibold tabular-nums">
                <bdi>{durationText(t, span.days)}</bdi>{' '}
                <span className="font-normal text-muted-foreground">
                  ({t.sample}: {span.count})
                </span>
              </dd>
              <dd className="text-muted-foreground">{hint}</dd>
            </div>
          ))}
        </dl>
      </Part>
      <Part name="interviews" title={t.interviews} hint={t.interviewsHint}>
        <Rate
          value={rateText(
            t,
            interviews.absent,
            interviews.absent + interviews.attended
          )}
          counts={[
            [t.attended, interviews.attended],
            [t.absent, interviews.absent],
            [t.notRecorded, interviews.unrecorded],
            [t.upcoming, interviews.upcoming]
          ]}
        />
      </Part>
      <Part name="offers" title={t.offers} hint={t.offersHint}>
        <Rate
          value={rateText(t, offers.accepted, offers.accepted + offers.declined)}
          counts={[
            [t.accepted, offers.accepted],
            [t.declined, offers.declined],
            [t.waiting, offers.waiting]
          ]}
        />
      </Part>
    </>
  )
}
