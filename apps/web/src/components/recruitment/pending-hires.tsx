import { useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { approveHire, fetchHireQueue } from '@/lib/server/pending-hires'
import { OfferApprovals } from './offer-approvals'
import { OnboardingTasks } from './onboarding-tasks'

type Props = {
  workspaceSlug: string
  ar: boolean
  /** Controlled by the Today metric that opens the approval queue. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * Counts requests from the Today metric. A new value returns an already
   * open panel to the first page of pending approvals.
   */
  request?: number
}

export function PendingHires({
  workspaceSlug,
  ar,
  open: controlled,
  onOpenChange,
  request = 0
}: Props) {
  const id = useId()
  const [uncontrolled, setUncontrolled] = useState(false)
  const open = controlled ?? uncontrolled
  const setOpen = onOpenChange ?? setUncontrolled
  const [employees, setEmployees] = useState(false)
  const [page, setPage] = useState(0)
  // Each opening, and each Today request while already open on New
  // employees or a later page, starts on the first page of pending approvals
  // so the count matches the list it opens.
  const [seen, setSeen] = useState({ open, request })
  if (open !== seen.open || request !== seen.request) {
    setSeen({ open, request })
    if (open) {
      setEmployees(false)
      setPage(0)
    }
  }
  const client = useQueryClient()
  // A second click can arrive before the mutation state re-renders. One
  // approval per form submission keeps a duplicate from replacing success.
  const approving = useRef(false)
  const key = ['pending-hires', workspaceSlug, id]
  const queue = useQuery({
    queryKey: [...key, employees, page],
    enabled: open,
    retry: false,
    gcTime: 0,
    queryFn: () => fetchHireQueue({ data: { workspaceSlug, employees, page } })
  })
  const save = useMutation({
    mutationFn: (action: () => Promise<void>) => action(),
    retry: false,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key })
      await client.invalidateQueries({ queryKey: ['recruitment-today'] })
      await client.invalidateQueries({ queryKey: ['candidate-profile'] })
    }
  })
  const labels = ar
    ? ['بانتظار الاعتماد', 'الموظفون الجدد']
    : ['Pending approval', 'New employees']
  return (
    <section
      id="ats-hires"
      className="scroll-mt-20 rounded-2xl border border-border bg-card p-5"
      dir={ar ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {ar ? 'اعتماد التعيينات وتهيئة الموظفين' : 'Hiring approvals and onboarding'}
        </h2>
        <Button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open && (ar ? 'إغلاق' : 'Close')}
          {!open && (ar ? 'مراجعة التعيينات' : 'Review hires')}
        </Button>
      </div>
      <div hidden={!open} id={id} className="mt-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {labels.map((label, index) => (
            <Button
              key={label}
              type="button"
              variant={employees === (index === 1) ? 'default' : 'outline'}
              aria-pressed={employees === (index === 1)}
              disabled={save.isPending}
              onClick={() => {
                save.reset()
                setEmployees(index === 1)
                setPage(0)
              }}
            >
              {label}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={queue.isFetching || save.isPending}
            onClick={() => void queue.refetch()}
          >
            {ar ? 'تحديث' : 'Refresh'}
          </Button>
        </div>
        {open && !employees && page === 0 && (
          <OfferApprovals workspaceSlug={workspaceSlug} ar={ar} />
        )}
        {!employees && (
          <p className="text-sm text-muted-foreground">
            {ar
              ? 'تظهر هنا الطلبات المحالة للموارد البشرية بعد التعيين. راجع البيانات واختر تاريخ المباشرة لإنشاء ملف الموظف.'
              : 'Review hired applications referred to HR. Confirm the details and start date to create an employee record.'}
          </p>
        )}
        {save.isError && (
          <p role="alert">
            {ar
              ? 'تعذر الحفظ. حدّث القائمة وراجع البيانات.'
              : 'Could not save. Refresh the list and check the details.'}
          </p>
        )}
        {save.isSuccess && (
          <output>
            {!employees &&
              (ar
                ? 'تم إنشاء الملف في الموظفين الجدد.'
                : 'Record created under New employees.')}
          </output>
        )}
        {queue.isError && (
          <p role="alert">{ar ? 'تعذر تحميل القائمة.' : 'Could not load hires.'}</p>
        )}
        {queue.isPending && <output>{ar ? 'جارٍ التحميل…' : 'Loading…'}</output>}
        {queue.isSuccess && queue.data.rows.length === 0 && (
          <p>{ar ? 'لا توجد سجلات هنا.' : 'No records here.'}</p>
        )}
        {queue.isSuccess &&
          queue.data.rows.length > 0 &&
          queue.data.rows.map((row) => (
            <article key={row.id} className="space-y-3 border-t border-border py-4">
              <div className="space-y-1">
                <h3 className="font-semibold">
                  <bdi>{row.name}</bdi>
                </h3>
                <p className="text-sm">
                  <bdi>{row.title}</bdi>{' '}
                  {row.department && <bdi>· {row.department}</bdi>}
                </p>
                <p className="text-sm text-muted-foreground break-all">
                  <bdi>{row.email}</bdi> <bdi>{row.phone}</bdi>
                </p>
              </div>
              {employees ? (
                <div className="space-y-3">
                  <p className="text-sm">
                    {ar ? 'تاريخ المباشرة' : 'Start date'} <bdi>{row.startDate}</bdi>
                  </p>
                  <OnboardingTasks
                    workspaceSlug={workspaceSlug}
                    employeeId={row.id}
                    startDate={row.startDate}
                    tasks={row.tasks}
                    owners={queue.data.owners}
                    ar={ar}
                  />
                </div>
              ) : (
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const startDate = new FormData(e.currentTarget).get('startDate')
                    if (!startDate || startDate instanceof File || approving.current) {
                      return
                    }
                    approving.current = true
                    save.mutate(
                      () =>
                        approveHire({
                          data: {
                            workspaceSlug,
                            applicationId: row.id,
                            startDate,
                            lang: ar ? 'ar' : 'en'
                          }
                        }),
                      {
                        onSettled: () => {
                          approving.current = false
                        }
                      }
                    )
                  }}
                >
                  <Label className="grid gap-2">
                    {ar ? 'تاريخ المباشرة' : 'Start date'}
                    <Input
                      type="date"
                      name="startDate"
                      required
                      defaultValue={row.startDate}
                    />
                  </Label>
                  {row.openConditions > 0 && (
                    <p className="basis-full text-sm">
                      {ar
                        ? `شروط قبل المباشرة لم تكتمل: ${row.openConditions.toLocaleString('ar-EG')}. أكملها أو أعفِ منها من ملف المرشح قبل الاعتماد.`
                        : `Conditions before joining still open: ${row.openConditions}. Meet or waive them in the candidate's profile before approving.`}
                    </p>
                  )}
                  <Button
                    type="submit"
                    disabled={save.isPending || row.openConditions > 0}
                  >
                    {ar ? 'اعتماد وإنشاء ملف الموظف' : 'Approve and create employee'}
                  </Button>
                </form>
              )}
            </article>
          ))}
        {(page > 0 || queue.data?.more) && (
          <div className="flex gap-2">
            <Button
              type="button"
              disabled={page === 0 || save.isPending}
              onClick={() => setPage(page - 1)}
            >
              {ar ? 'السابق' : 'Previous'}
            </Button>
            <Button
              type="button"
              disabled={!queue.data?.more || save.isPending}
              onClick={() => setPage(page + 1)}
            >
              {ar ? 'التالي' : 'Next'}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
