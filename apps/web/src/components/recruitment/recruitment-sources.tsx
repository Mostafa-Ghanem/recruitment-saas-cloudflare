import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { loadRecruitmentSources } from '@/lib/server/recruitment-sources'

export function RecruitmentSources({
  workspaceSlug,
  ar
}: {
  workspaceSlug: string
  ar: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const report = useQuery({
    queryKey: ['recruitment-sources', workspaceSlug, id, page],
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: () => loadRecruitmentSources({ data: { workspaceSlug, page } })
  })
  const columns = ar
    ? [
        'المصدر',
        'الحملة',
        'الطلبات',
        'في المقابلة',
        'مرفوض',
        'تم التعيين',
        'نسبة التعيين'
      ]
    : [
        'Source',
        'Campaign',
        'Applications',
        'Interviewing',
        'Rejected',
        'Hired',
        'Hire rate'
      ]
  return (
    <section
      className="rounded-2xl border border-border bg-card p-5"
      dir={ar ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {ar ? 'أداء مصادر التوظيف' : 'Recruitment sources'}
        </h2>
        <Button
          type="button"
          aria-controls={id}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open && (ar ? 'إغلاق' : 'Close')}
          {!open && (ar ? 'عرض التقرير' : 'View report')}
        </Button>
      </div>
      <div hidden={!open} id={id} className="mt-4 space-y-4">
        <p className="text-sm text-muted-foreground">
          {ar
            ? 'جميع الوظائف منذ البداية حسب المرحلة الحالية. نسبة التعيين هي عدد التعيينات من إجمالي طلبات كل حملة.'
            : 'All jobs, all time, by current stage. Hire rate is hires divided by applications for each campaign.'}
        </p>
        {report.isError && (
          <p role="alert">
            {ar ? 'تعذر تحميل التقرير.' : 'Could not load the report.'}
          </p>
        )}
        {report.isPending && <output>{ar ? 'جارٍ التحميل…' : 'Loading…'}</output>}
        {report.isSuccess && report.data.rows.length === 0 && (
          <p>{ar ? 'لا توجد طلبات.' : 'No applications.'}</p>
        )}
        {report.isSuccess && report.data.rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm tabular-nums">
              <thead>
                <tr>
                  {columns.map((label) => (
                    <th
                      scope="col"
                      key={label}
                      className="whitespace-nowrap p-2 text-start text-muted-foreground"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.data.rows.map((row) => (
                  <tr
                    className="border-t border-border"
                    key={JSON.stringify([row.source, row.campaign])}
                  >
                    <th scope="row" className="max-w-48 break-words p-2 text-start">
                      <bdi>{row.source || (ar ? 'غير محدد' : 'Unattributed')}</bdi>
                    </th>
                    <td className="max-w-48 break-words p-2">
                      <bdi>{row.campaign || '—'}</bdi>
                    </td>
                    <td className="p-2">{row.applications}</td>
                    <td className="p-2">{row.interviewing}</td>
                    <td className="p-2">{row.rejected}</td>
                    <td className="p-2">{row.hired}</td>
                    <td className="p-2 font-semibold">
                      {((row.hired * 100) / row.applications).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {page > 0 && (
            <Button type="button" onClick={() => setPage(page - 1)}>
              {ar ? 'السابق' : 'Previous'}
            </Button>
          )}
          {report.data?.more && (
            <Button type="button" onClick={() => setPage(page + 1)}>
              {ar ? 'التالي' : 'Next'}
            </Button>
          )}
          <Button
            type="button"
            disabled={report.isFetching}
            onClick={() => void report.refetch()}
          >
            {ar ? 'تحديث' : 'Refresh'}
          </Button>
        </div>
      </div>
    </section>
  )
}
