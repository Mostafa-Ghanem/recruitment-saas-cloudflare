import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { type ReportFilters } from '@/lib/server/recruitment-report'
import {
  loadRecruitmentSources,
  type RecruitmentSource
} from '@/lib/server/recruitment-sources'
import { ReportTable } from './report-table'
import { type ReportWords } from './report-words'

/** Without a source there is nothing to have paid for; "—" says so. */
function spendText(t: ReportWords, row: RecruitmentSource) {
  if (!row.source) {
    return '—'
  }
  return row.spend ? t.recorded : t.notRecorded
}

/** The report's applications by source and campaign. Keyed by its filters. */
export function RecruitmentSources({
  filters,
  actorId,
  t
}: {
  filters: ReportFilters
  actorId: string
  t: ReportWords
}) {
  const [page, setPage] = useState(0)
  const report = useQuery({
    queryKey: ['recruitment-report', actorId, 'sources', filters, page],
    retry: false,
    queryFn: () => loadRecruitmentSources({ data: { ...filters, page } })
  })
  return (
    <section className="grid gap-2" data-report="sources">
      <h3 className="font-semibold">{t.sources}</h3>
      <p className="text-sm text-muted-foreground">{t.sourcesHint}</p>
      {report.isError && <p role="alert">{t.failed}</p>}
      {report.isPending && <output>{t.loading}</output>}
      {report.isSuccess && (
        <ReportTable
          caption={t.sources}
          columns={[
            t.source,
            t.campaign,
            t.applications,
            t.interviewing,
            t.rejected,
            t.hired,
            t.hireRate,
            t.spend
          ]}
          rows={report.data.rows.map((row) => ({
            key: JSON.stringify([row.source, row.campaign]),
            cells: [
              row.source || t.noSource,
              row.campaign || '—',
              row.applications,
              row.interviewing,
              row.rejected,
              row.hired,
              `${((row.hired * 100) / row.applications).toFixed(1)}%`,
              spendText(t, row)
            ]
          }))}
        />
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {page > 0 && (
          <Button type="button" variant="outline" onClick={() => setPage(page - 1)}>
            {t.previous}
          </Button>
        )}
        {report.data?.more && (
          <Button type="button" variant="outline" onClick={() => setPage(page + 1)}>
            {t.next}
          </Button>
        )}
      </div>
    </section>
  )
}
