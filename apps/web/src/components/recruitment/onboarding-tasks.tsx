import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  removeTaskServerFn,
  saveTaskServerFn,
  setTaskDoneServerFn,
  type OnboardingTask,
  type TaskOwner,
  type TaskResult
} from '@/lib/server/onboarding'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { calendarDay } from './interview-time'
import { fieldText } from './offer-form'

const words = {
  ar: {
    title: 'مهام التهيئة',
    none: 'لا توجد مهام.',
    add: 'إضافة مهمة',
    edit: 'تعديل',
    remove: 'حذف',
    named: (action: string, title: string) => `${action}: ${title}`,
    task: 'المهمة',
    owner: 'المسؤول',
    noOwner: 'بلا مسؤول',
    choose: 'اختر المسؤول',
    due: 'تاريخ الاستحقاق',
    late: 'متأخرة',
    save: 'حفظ المهمة',
    cancel: 'إلغاء',
    stale: 'غيّر شخص آخر هذه المهمة قبلك. لم يُحفظ تغييرك، وعُرضت الحالة الحالية.',
    failed: 'تعذر الحفظ.'
  },
  en: {
    title: 'Onboarding tasks',
    none: 'No tasks.',
    add: 'Add task',
    edit: 'Edit',
    remove: 'Delete',
    named: (action: string, title: string) => `${action}: ${title}`,
    task: 'Task',
    owner: 'Owner',
    noOwner: 'No owner',
    choose: 'Choose the owner',
    due: 'Due date',
    late: 'Overdue',
    save: 'Save task',
    cancel: 'Cancel',
    stale:
      'Someone else changed this task first. Your change was not saved; the current state is shown.',
    failed: 'Could not save.'
  }
}

/** What a new employee needs, each with an owner and a due day. */
export function OnboardingTasks({
  workspaceSlug,
  employeeId,
  startDate,
  tasks,
  owners,
  ar
}: {
  workspaceSlug: string
  employeeId: string
  startDate: string
  tasks: ReadonlyArray<OnboardingTask>
  owners: ReadonlyArray<TaskOwner>
  ar: boolean
}) {
  const t = words[ar ? 'ar' : 'en']
  const client = useQueryClient()
  const [editing, setEditing] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (run: () => Promise<TaskResult>) => run(),
    retry: false,
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey: ['pending-hires'] })
      await client.invalidateQueries({ queryKey: ['candidate-profile'] })
      if (result.ok) {
        setEditing(null)
      }
    }
  })
  // Rendered only after the panel opens on the client, so the zone is known.
  const today = calendarDay(viewerTimeZone())
  const refused = save.data && !save.data.ok
  function form(task: OnboardingTask | null) {
    return (
      <form
        className="grid min-w-0 flex-1 basis-full gap-3 rounded-xl border border-border p-3"
        onSubmit={(event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          save.mutate(() =>
            saveTaskServerFn({
              data: {
                workspaceSlug,
                employeeId,
                current: task && { id: task.id, revision: task.revision },
                title: fieldText(fields, 'task-title'),
                ownerId: fieldText(fields, 'task-owner'),
                dueOn: fieldText(fields, 'task-due')
              }
            })
          )
        }}
      >
        <Label className="grid gap-1.5">
          <span>{t.task}</span>
          <Input
            name="task-title"
            dir="auto"
            required
            maxLength={200}
            defaultValue={task?.title}
          />
        </Label>
        <Label className="grid gap-1.5">
          <span>{t.owner}</span>
          <select
            name="task-owner"
            required
            defaultValue={task?.ownerId ?? ''}
            className="h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm"
          >
            <option value="">{t.choose}</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.name}
              </option>
            ))}
          </select>
        </Label>
        <Label className="grid gap-1.5">
          <span>{t.due}</span>
          <Input
            name="task-due"
            type="date"
            max="2100-12-31"
            required
            defaultValue={task?.dueOn ?? startDate}
          />
        </Label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="xs" disabled={save.isPending}>
            {t.save}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setEditing(null)}
          >
            {t.cancel}
          </Button>
        </div>
      </form>
    )
  }
  return (
    <div data-onboarding className="grid min-w-0 gap-2 text-sm">
      <h4 className="font-medium">
        {t.title}{' '}
        <span className="tabular-nums">
          {tasks.filter((task) => task.done).length}/{tasks.length}
        </span>
      </h4>
      {tasks.length === 0 && <p className="text-muted-foreground">{t.none}</p>}
      <ul className="grid gap-2">
        {tasks.map((task) => (
          <li
            key={task.id}
            data-task={task.id}
            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
          >
            {editing === task.id ? (
              // A newer revision restarts the form on what is stored now.
              <div key={task.revision} className="contents">
                {form(task)}
              </div>
            ) : (
              <>
                <Label className="flex min-h-11 min-w-0 items-center gap-2 font-normal">
                  <Checkbox
                    checked={task.done}
                    disabled={save.isPending}
                    onCheckedChange={(done) =>
                      save.mutate(() =>
                        setTaskDoneServerFn({
                          data: {
                            workspaceSlug,
                            current: { id: task.id, revision: task.revision },
                            done
                          }
                        })
                      )
                    }
                  />
                  <bdi className="min-w-0 wrap-anywhere">{task.title}</bdi>
                </Label>
                <span className="text-xs text-muted-foreground">
                  <bdi>{task.ownerName ?? t.noOwner}</bdi> · <bdi>{task.dueOn}</bdi>
                </span>
                {!task.done && task.dueOn < today && (
                  <Badge variant="warn">{t.late}</Badge>
                )}
                <span className="ms-auto flex gap-1">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={t.named(t.edit, task.title)}
                    onClick={() => {
                      save.reset()
                      setEditing(task.id)
                    }}
                  >
                    {t.edit}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={save.isPending}
                    aria-label={t.named(t.remove, task.title)}
                    onClick={() =>
                      save.mutate(() =>
                        removeTaskServerFn({
                          data: {
                            workspaceSlug,
                            current: { id: task.id, revision: task.revision }
                          }
                        })
                      )
                    }
                  >
                    {t.remove}
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {editing === 'new' ? (
        form(null)
      ) : (
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            save.reset()
            setEditing('new')
          }}
        >
          {t.add}
        </Button>
      )}
      {(save.isError || refused) && (
        <p role="alert" className="text-destructive">
          {refused ? t.stale : t.failed}
        </p>
      )}
    </div>
  )
}
