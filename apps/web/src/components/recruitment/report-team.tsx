import { type ReportFilters } from '@/lib/server/report-filters'
import { useQuery } from '@tanstack/react-query'
import { loadTeamReportServerFn } from '@/lib/server/recruitment-report'
import { ReportTable } from './report-table'
import { type ReportWords } from './report-words'

/** Rendered for administrators; the server refuses everyone else. */
export function ReportTeam({
  filters,
  actorId,
  t
}: {
  filters: ReportFilters
  actorId: string
  t: ReportWords
}) {
  const team = useQuery({
    queryKey: ['recruitment-report', actorId, 'team', filters],
    retry: false,
    queryFn: () => loadTeamReportServerFn({ data: filters })
  })
  return (
    <section className="grid gap-2" data-report="team">
      <h3 className="font-semibold">{t.team}</h3>
      <p className="text-sm text-muted-foreground">{t.teamHint}</p>
      {team.isError && <p role="alert">{t.failed}</p>}
      {team.isPending && <output>{t.loading}</output>}
      {team.data?.length === 0 && <p className="text-sm">{t.teamEmpty}</p>}
      {team.data && team.data.length > 0 && (
        <ReportTable
          caption={t.team}
          columns={[
            t.member,
            t.worked,
            t.moves,
            t.contacts,
            t.scheduled,
            t.evaluations,
            t.hires
          ]}
          rows={team.data.map((row) => ({
            key: row.id,
            cells: [
              row.name ?? t.formerMember,
              row.applications,
              row.moves,
              row.contacts,
              row.interviews,
              row.evaluations,
              row.hires
            ]
          }))}
        />
      )}
    </section>
  )
}
