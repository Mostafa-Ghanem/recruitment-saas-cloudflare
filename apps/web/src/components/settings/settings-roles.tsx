import { useId, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'

import { Panel } from '@/components/page/panel'
import { WorkspaceLink } from '@/components/workspace-link'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useServerAction } from '@/hooks/use-server-action'
import { assign } from '@/lib/server/recruitment-team'
import {
  type RecruitmentRoleRow,
  type RecruitmentSettingsSegment
} from '@/lib/server/settings-hub'

/**
 * The recruitment roles tab of the settings hub (Phase 2D.7). Owners and
 * admins give a workspace member one recruitment role: recruiter for every
 * job, or hiring manager / interviewer on chosen jobs. Each role states what it
 * sees, so the choice is made knowingly. Revoking access asks for an in-app
 * confirmation; the assignment itself is the existing guarded server call.
 */

type Role = RecruitmentRoleRow['permission']

const copy = {
  ar: {
    title: 'أدوار التوظيف',
    description:
      'أعطِ كل عضو دورًا واحدًا في التوظيف. المالك والمدير يملكان كل الصلاحيات من دورهما في الشركة ولا يحتاجان دورًا هنا.',
    guide: 'ما يراه كل دور',
    roles: {
      recruiter: {
        name: 'مسؤول التوظيف',
        sees: 'كل الوظائف والمرشحين والمسار والمقابلات والعروض، ويضيف الوظائف وينقل المرشحين.',
        hidden: 'لا يرى إعدادات الشركة ولا الفوترة، ولا يعتمد التعيين ولا يغيّر الأدوار.'
      },
      manager: {
        name: 'المدير المباشر',
        sees: 'الوظائف المسندة إليه: كل مرشحيها ومراحلهم، ويكتب تقييمه.',
        hidden: 'لا يرى الوظائف الأخرى، ولا ينشئ وظائف ولا عروضًا.'
      },
      interviewer: {
        name: 'المحاور',
        sees: 'مرشحو الوظائف المسندة إليه في مرحلة المقابلة فقط، ليقيّمهم.',
        hidden: 'لا بيانات تواصل ولا سيرة ولا عروض ولا ملاحظات الفريق.'
      },
      none: {
        name: 'بدون دور توظيف',
        sees: 'نظرة الشركة العامة وقائمة الفريق فقط.',
        hidden: 'لا يظهر له قسم التوظيف.'
      }
    },
    seesLabel: 'يرى',
    hiddenLabel: 'لا يرى',
    members: 'الأعضاء',
    noMembers:
      'لا يوجد أعضاء بدور «عضو» بعد. ادعُ زملاءك من تبويب الفريق ثم عد لإسناد أدوارهم.',
    toTeam: 'الذهاب إلى الفريق',
    current: 'الدور الحالي',
    onJobs: 'على',
    change: 'تغيير الدور',
    changeFor: (name: string) => `تغيير دور ${name}`,
    roleField: 'الدور',
    jobField: 'الوظائف',
    closed: 'مغلقة',
    noJobs: 'لا توجد وظيفة مسودة أو منشورة لإسنادها. أنشئ وظيفة أولًا.',
    jobRequired: 'اختر وظيفة واحدة على الأقل.',
    draft: 'مسودة',
    save: 'حفظ الدور',
    revoke: 'سحب صلاحية التوظيف',
    cancel: 'إلغاء',
    saved: (name: string) => `حُفظ دور ${name}`,
    failed: 'تعذر حفظ الدور',
    stale:
      'غيّر مدير آخر هذا الدور قبلك ولم يُحفظ تغييرك. راجع الدور الحالي ثم أعد المحاولة.',
    confirmTitle: (name: string) => `سحب صلاحية التوظيف من ${name}؟`,
    confirmBody: (name: string) =>
      `سيفقد ${name} الوصول إلى التوظيف فورًا، ويبقى عضوًا في الشركة. يمكنك إسناد دور جديد لاحقًا.`,
    confirm: 'سحب الصلاحية',
    replaceNote: 'إلغاء تحديد وظيفة يوقف وصوله إليها وحدها.'
  },
  en: {
    title: 'Recruitment roles',
    description:
      'Give each member one recruitment role. Owners and admins already have full access through their company role and need no role here.',
    guide: 'What each role sees',
    roles: {
      recruiter: {
        name: 'Recruiter',
        sees: 'Every job, candidate, the pipeline, interviews and offers; adds jobs and moves candidates.',
        hidden: 'No company settings or billing; cannot approve hires or change roles.'
      },
      manager: {
        name: 'Hiring manager',
        sees: 'Their assigned jobs: all candidates and their stages, and writes their review.',
        hidden: 'No other jobs; cannot create jobs or offers.'
      },
      interviewer: {
        name: 'Interviewer',
        sees: 'Only candidates of their assigned jobs who are at the interview stage, to review them.',
        hidden: 'No contact details, CVs, offers or team notes.'
      },
      none: {
        name: 'No recruitment role',
        sees: 'The company overview and the team list only.',
        hidden: 'The recruitment section does not appear.'
      }
    },
    seesLabel: 'Sees',
    hiddenLabel: 'Does not see',
    members: 'Members',
    noMembers:
      'No one has the member role yet. Invite colleagues from the Team tab, then come back to give them a role.',
    toTeam: 'Go to Team',
    current: 'Current role',
    onJobs: 'on',
    change: 'Change role',
    changeFor: (name: string) => `Change role for ${name}`,
    roleField: 'Role',
    jobField: 'Jobs',
    closed: 'closed',
    noJobs: 'There is no draft or published job to assign. Create a job first.',
    jobRequired: 'Choose at least one job.',
    draft: 'draft',
    save: 'Save role',
    revoke: 'Revoke recruitment access',
    cancel: 'Cancel',
    saved: (name: string) => `Role saved for ${name}`,
    failed: 'Could not save the role',
    stale:
      'Another administrator changed this role first, so your change was not saved. Check the current role and try again.',
    confirmTitle: (name: string) => `Revoke recruitment access for ${name}?`,
    confirmBody: (name: string) =>
      `${name} loses access to recruitment immediately and stays a member of the company. You can give them a role again later.`,
    confirm: 'Revoke access',
    replaceNote: 'Clearing a job stops access to that job only.'
  }
}

type Copy = (typeof copy)['en']
const roleOrder: ReadonlyArray<Role> = ['recruiter', 'manager', 'interviewer', 'none']
function needsJob(role: Role) {
  return role === 'manager' || role === 'interviewer'
}

type JobOption = { readonly id: string; readonly title: string; readonly note: string }

/** Open jobs, plus the member's closed ones so that saving does not drop them. */
function jobOptions(
  jobs: RecruitmentSettingsSegment['jobs'],
  member: RecruitmentRoleRow,
  t: Copy
): ReadonlyArray<JobOption> {
  const open = new Set(jobs.map((job) => job.id))
  return [
    ...jobs.map((job) => ({
      id: job.id,
      title: job.title,
      note: job.status === 'draft' ? ` (${t.draft})` : ''
    })),
    ...member.jobs.flatMap((job) =>
      open.has(job.id) ? [] : [{ id: job.id, title: job.title, note: ` (${t.closed})` }]
    )
  ]
}

function JobField({
  id,
  options,
  value,
  invalid,
  t,
  onChange
}: {
  readonly id: string
  readonly options: ReadonlyArray<JobOption>
  readonly value: ReadonlySet<string>
  readonly invalid: boolean
  readonly t: Copy
  readonly onChange: (jobId: string, checked: boolean) => void
}) {
  if (options.length === 0) {
    return (
      <p role="alert" className="text-sm text-status-warn">
        {t.noJobs}
      </p>
    )
  }
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      className="grid min-w-0 gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-describedby={invalid ? `${id}-error` : undefined}
    >
      <legend className="mb-1.5 text-sm font-medium">{t.jobField}</legend>
      <div className="grid max-h-64 min-w-0 gap-1 overflow-y-auto rounded-md border border-input bg-field p-1.5">
        {options.map((job) => (
          <Label
            key={job.id}
            className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 px-2 font-normal"
          >
            <Checkbox
              checked={value.has(job.id)}
              onCheckedChange={(checked) => onChange(job.id, checked)}
            />
            <span className="min-w-0 wrap-anywhere">
              <bdi>{job.title}</bdi>
              {job.note}
            </span>
          </Label>
        ))}
      </div>
      {invalid ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {t.jobRequired}
        </p>
      ) : null}
    </fieldset>
  )
}

function RoleEditor({
  workspaceSlug,
  member,
  jobs,
  t,
  onDone
}: {
  readonly workspaceSlug: string
  readonly member: RecruitmentRoleRow
  readonly jobs: RecruitmentSettingsSegment['jobs']
  readonly t: Copy
  readonly onDone: () => void
}) {
  const baseId = useId()
  // The editor opens for one member and closes on save, so the draft role
  // never outlives the row it was seeded from.
  // oxlint-disable-next-line react-doctor/no-derived-useState -- an editable draft seeded once from the saved role
  const [role, setRole] = useState<Role>(member.permission)
  const saved = member.jobs.map((job) => job.id)
  const [jobIds, setJobIds] = useState<ReadonlySet<string>>(() => new Set(saved))
  const options = jobOptions(jobs, member, t)
  const [jobTouched, setJobTouched] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const router = useRouter()
  const save = useServerAction(
    (input: { readonly permission: Role; readonly jobIds: ReadonlyArray<string> }) =>
      assign({
        data: {
          workspaceSlug,
          memberId: member.id,
          ...input,
          expected: { permission: member.permission, jobIds: saved }
        }
      }),
    {
      failureMessage: t.failed,
      identityKey: `${workspaceSlug}:${member.id}`,
      // The editor closes on success, so the refresh runs here, before it
      // unmounts, rather than after the callback.
      invalidate: false,
      onSuccess: async (result) => {
        await router.invalidate()
        if (result.ok) {
          toast.success(t.saved(member.name))
        } else {
          toast.error(t.stale)
        }
        onDone()
      }
    }
  )
  const jobMissing = needsJob(role) && jobIds.size === 0
  const revoking = role === 'none' && member.permission !== 'none'
  const unchanged =
    role === member.permission &&
    (!needsJob(role) ||
      (jobIds.size === saved.length && saved.every((id) => jobIds.has(id))))
  return (
    <form
      className="grid gap-4 rounded-md border border-border bg-surface-2 p-3 sm:p-4"
      aria-label={t.changeFor(member.name)}
      onSubmit={(event) => {
        event.preventDefault()
        if (jobMissing) {
          setJobTouched(true)
          document.getElementById(`${baseId}-job`)?.focus()
          return
        }
        if (revoking) {
          setConfirming(true)
          return
        }
        save.run({ permission: role, jobIds: needsJob(role) ? [...jobIds] : [] })
      }}
    >
      <div className="grid min-w-0 gap-2">
        <p id={`${baseId}-role`} className="text-sm font-medium">
          {t.roleField}
        </p>
        <RadioGroup<Role>
          name="permission"
          value={role}
          aria-labelledby={`${baseId}-role`}
          onValueChange={(value) => setRole(value)}
        >
          {roleOrder.map((option) => (
            <Label
              key={option}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border bg-card p-2.5 font-normal has-data-checked:border-primary has-data-checked:bg-primary-soft"
            >
              <RadioGroupItem value={option} className="mt-1" />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-sm font-medium">{t.roles[option].name}</span>
                <span className="text-xs break-words text-muted-foreground">
                  {t.roles[option].sees}
                </span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      </div>
      {needsJob(role) ? (
        <JobField
          id={`${baseId}-job`}
          options={options}
          value={jobIds}
          invalid={jobTouched && jobMissing}
          t={t}
          onChange={(id, checked) => {
            const next = new Set(jobIds)
            if (checked) {
              next.add(id)
            } else {
              next.delete(id)
            }
            setJobIds(next)
          }}
        />
      ) : null}
      <p className="text-xs text-muted-foreground">{t.replaceNote}</p>
      {save.error === null ? null : (
        <p role="alert" className="text-sm text-destructive">
          {save.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={revoking ? 'destructive' : 'default'}
          disabled={
            save.pending || unchanged || (needsJob(role) && options.length === 0)
          }
        >
          {revoking ? t.revoke : t.save}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          {t.cancel}
        </Button>
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogTitle>{t.confirmTitle(member.name)}</AlertDialogTitle>
          <AlertDialogDescription>{t.confirmBody(member.name)}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={save.pending}
              onClick={() => {
                setConfirming(false)
                save.run({ permission: 'none', jobIds: [] })
              }}
            >
              {t.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  )
}

export function SettingsRoles({
  workspaceSlug,
  segment,
  ar
}: {
  readonly workspaceSlug: string
  readonly segment: RecruitmentSettingsSegment
  readonly ar: boolean
}) {
  const t = ar ? copy.ar : copy.en
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <div className="grid min-w-0 gap-6">
      <Panel title={t.title} description={t.description}>
        <h3 className="text-sm font-semibold">{t.guide}</h3>
        <ul className="grid gap-3 sm:grid-cols-2" aria-label={t.guide}>
          {roleOrder.map((role) => (
            <li
              key={role}
              className="grid min-w-0 content-start gap-1.5 rounded-md border border-border p-3"
            >
              <p className="text-sm font-semibold">{t.roles[role].name}</p>
              <p className="text-sm break-words">
                <span className="font-medium">{t.seesLabel}: </span>
                <span className="text-muted-foreground">{t.roles[role].sees}</span>
              </p>
              <p className="text-sm break-words">
                <span className="font-medium">{t.hiddenLabel}: </span>
                <span className="text-muted-foreground">{t.roles[role].hidden}</span>
              </p>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title={t.members}>
        {segment.roles.length === 0 ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{t.noMembers}</p>
            <WorkspaceLink
              to="/workspaces/$workspaceSlug/settings"
              workspaceSlug={workspaceSlug}
              search={{ tab: 'team' }}
              className="w-fit text-sm font-medium text-primary-ink underline underline-offset-4"
            >
              {t.toTeam}
            </WorkspaceLink>
          </div>
        ) : (
          <ul className="grid divide-y divide-border" aria-label={t.members}>
            {segment.roles.map((member) => (
              <li
                key={member.id}
                className="grid min-w-0 gap-3 py-3"
                data-recruitment-member={member.email}
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                  <div className="grid min-w-0 gap-0.5">
                    <p className="text-sm font-medium break-words">
                      <bdi>{member.name}</bdi>
                    </p>
                    <p className="text-xs break-all text-muted-foreground">
                      <bdi>{member.email}</bdi>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="sr-only">{t.current}: </span>
                      <span className="inline-flex rounded-sm bg-primary-soft px-1.5 py-0.5 font-medium text-primary-ink">
                        {t.roles[member.permission].name}
                      </span>
                      {member.jobs.length === 0 ? null : <> {t.onJobs} </>}
                      {member.jobs.map((job, index) => (
                        <span key={job.id}>
                          {index > 0 ? ' · ' : null}
                          <bdi className="bidi-plaintext">{job.title}</bdi>
                        </span>
                      ))}
                    </p>
                  </div>
                  {editing === member.id ? null : (
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={t.changeFor(member.name)}
                      onClick={() => setEditing(member.id)}
                    >
                      {t.change}
                    </Button>
                  )}
                </div>
                {editing === member.id ? (
                  <RoleEditor
                    workspaceSlug={workspaceSlug}
                    member={member}
                    jobs={segment.jobs}
                    t={t}
                    onDone={() => setEditing(null)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
