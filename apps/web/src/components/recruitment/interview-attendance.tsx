import { useId } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Label } from '@/components/ui/label'
import { type HiringActivity } from '@/lib/server/hiring'
import { recordAttendanceServerFn } from '@/lib/server/interview-attendance'
import { requisitionField } from './requisition-words'

const words = {
  ar: {
    label: 'هل حضر المرشح؟',
    none: 'غير مسجل',
    yes: 'حضر',
    no: 'لم يحضر',
    upcoming: 'يُسجل الحضور بعد موعد المقابلة.',
    stale: 'سجّل زميل نتيجة أخرى. حدّث السجل لعرضها.',
    failed: 'تعذر الحفظ. لم يتغير شيء.'
  },
  en: {
    label: 'Did the candidate attend?',
    none: 'Not recorded',
    yes: 'Attended',
    no: 'Did not attend',
    upcoming: 'Attendance is recorded after the interview time.',
    stale: 'A colleague recorded another answer. Reopen the activity to see it.',
    failed: 'Could not save. Nothing changed.'
  }
}

const values = { yes: true, no: false, none: null }

/** Remounted per stored answer, so an answer saved elsewhere replaces this one. */
export function InterviewAttendance({
  workspaceSlug,
  applicationId,
  interview,
  ar,
  onSaved
}: {
  workspaceSlug: string
  applicationId: string
  interview: HiringActivity
  ar: boolean
  onSaved: () => void
}) {
  const t = words[ar ? 'ar' : 'en']
  const id = useId()
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (attended: boolean | null) =>
      recordAttendanceServerFn({
        data: {
          workspaceSlug,
          applicationId,
          activityId: interview.id,
          attended,
          expected: interview.attended === null ? null : interview.attended === 1
        }
      }),
    onSuccess: (saved) => {
      if (saved) {
        onSaved()
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['recruitment-report'] })
  })
  if (interview.upcoming) {
    return <p className="text-muted-foreground">{t.upcoming}</p>
  }
  let stored: keyof typeof values = 'none'
  if (interview.attended !== null) {
    stored = interview.attended === 1 ? 'yes' : 'no'
  }
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{t.label}</Label>
      <select
        id={id}
        className={requisitionField}
        value={stored}
        disabled={save.isPending}
        onChange={(event) => {
          const { value } = event.target
          if (value === 'yes' || value === 'no' || value === 'none') {
            save.mutate(values[value])
          }
        }}
      >
        <option value="none">{t.none}</option>
        <option value="yes">{t.yes}</option>
        <option value="no">{t.no}</option>
      </select>
      {save.isError && <p role="alert">{t.failed}</p>}
      {save.data === false && <p role="alert">{t.stale}</p>}
    </div>
  )
}
