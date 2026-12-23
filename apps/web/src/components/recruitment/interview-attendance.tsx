import { useId } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Label } from '@/components/ui/label'
import { recordAttendanceServerFn } from '@/lib/server/interview-attendance'
import { type Interview } from '@/lib/server/interviews'
import { requisitionField } from './requisition-words'
import { showsInterviews } from './use-interviews'

const words = {
  ar: {
    label: 'هل حضر المرشح؟',
    none: 'غير مسجل',
    yes: 'حضر',
    no: 'لم يحضر',
    upcoming: 'يُسجل الحضور بعد موعد المقابلة.',
    stale: 'سجّل زميل نتيجة أخرى. القائمة تعرضها الآن.',
    failed: 'تعذر الحفظ. لم يتغير شيء.'
  },
  en: {
    label: 'Did the candidate attend?',
    none: 'Not recorded',
    yes: 'Attended',
    no: 'Did not attend',
    upcoming: 'Attendance is recorded after the interview time.',
    stale: 'A colleague recorded another answer. The list now shows it.',
    failed: 'Could not save. Nothing changed.'
  }
}

const values = { yes: true, no: false, none: null }

/** One candidate's attendance at one interview. */
export function InterviewAttendance({
  workspaceSlug,
  interview,
  person,
  named,
  ar
}: {
  workspaceSlug: string
  interview: Pick<Interview, 'id' | 'upcoming'>
  person: Interview['participants'][number]
  /** Says who, when several candidates share the interview. */
  named: boolean
  ar: boolean
}) {
  const t = words[ar ? 'ar' : 'en']
  const id = useId()
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (attended: boolean | null) =>
      recordAttendanceServerFn({
        data: {
          workspaceSlug,
          applicationId: person.applicationId,
          interviewId: interview.id,
          attended,
          expected: person.attended === null ? null : person.attended === 1
        }
      }),
    // Reloaded after a refusal too, so a colleague's newer answer shows.
    onSettled: async () => {
      await client.invalidateQueries({ predicate: showsInterviews })
      await client.invalidateQueries({ queryKey: ['recruitment-report'] })
    }
  })
  if (interview.upcoming) {
    return <p className="text-muted-foreground">{t.upcoming}</p>
  }
  let stored: keyof typeof values = 'none'
  if (person.attended !== null) {
    stored = person.attended === 1 ? 'yes' : 'no'
  }
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>
        {t.label} {named && <bdi>{person.name}</bdi>}
      </Label>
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
