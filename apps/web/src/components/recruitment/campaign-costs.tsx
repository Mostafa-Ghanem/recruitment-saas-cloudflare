import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  loadCampaignCostsServerFn,
  type CampaignCost
} from '@/lib/server/campaign-spend'
import { type ReportFilters } from '@/lib/server/recruitment-report'
import { CampaignSpend } from './campaign-spend'
import { formatDay } from './follow-up-words'
import { ReportTable } from './report-table'
import { moneyText, spendWords, type SpendWords } from './spend-words'

export function CampaignCosts({
  filters,
  actorId,
  ar
}: {
  filters: ReportFilters
  actorId: string
  ar: boolean
}) {
  const t = spendWords[ar ? 'ar' : 'en']
  return (
    <section className="grid gap-3" data-report="costs">
      <h3 className="font-semibold">{t.title}</h3>
      {filters.jobId ? (
        <p className="text-sm">{t.jobFilter}</p>
      ) : (
        <CostTable filters={filters} actorId={actorId} ar={ar} t={t} />
      )}
      <CampaignSpend
        workspaceSlug={filters.workspaceSlug}
        actorId={actorId}
        ar={ar}
        t={t}
      />
    </section>
  )
}

function CostTable({
  filters,
  actorId,
  ar,
  t
}: {
  filters: ReportFilters
  actorId: string
  ar: boolean
  t: SpendWords
}) {
  const costs = useQuery({
    queryKey: ['recruitment-report', actorId, 'costs', filters],
    retry: false,
    queryFn: () => loadCampaignCostsServerFn({ data: filters })
  })
  if (costs.isPending) {
    return <output>{t.loading}</output>
  }
  if (costs.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2">
        {t.loadFailed}
        <Button type="button" variant="outline" onClick={() => void costs.refetch()}>
          {t.retry}
        </Button>
      </div>
    )
  }
  const { rows } = costs.data
  if (rows === null || rows.length === 0) {
    return <p className="text-sm">{rows ? t.none : t.tooMany}</p>
  }
  const unknown = rows.reduce((sum, row) => sum + row.unknown, 0)
  // Nobody to divide by means no cost to state, never a cost of zero.
  function each(row: CampaignCost, people: number) {
    return people > 0 ? moneyText(row.amountMinor / people, row.currency) : t.noData
  }
  return (
    <>
      <ul className="grid list-disc gap-1 ps-5 text-sm text-muted-foreground">
        <li>{t.hint}</li>
        <li>{t.qualified}</li>
        <li>{t.currencies}</li>
        <li>{t.attribution}</li>
      </ul>
      <ReportTable
        caption={t.title}
        columns={[
          t.source,
          t.campaign,
          t.spend,
          t.days,
          t.applicants,
          t.perApplicant,
          t.qualifiedCount,
          t.perQualified,
          t.hired,
          t.perHire
        ]}
        rows={rows.map((row) => ({
          key: JSON.stringify([row.source, row.campaign, row.currency]),
          cells: [
            row.source,
            row.campaign || t.noCampaign,
            moneyText(row.amountMinor, row.currency),
            `${formatDay(row.startsOn, ar)} – ${formatDay(row.endsOn, ar)}`,
            row.applicants,
            each(row, row.applicants),
            row.qualified,
            each(row, row.qualified),
            row.hired,
            each(row, row.hired)
          ]
        }))}
      />
      {unknown > 0 && (
        <p className="text-sm">
          {t.unknown} <bdi>{unknown}</bdi>
        </p>
      )}
    </>
  )
}
