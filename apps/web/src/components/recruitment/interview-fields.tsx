import { useId, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { interviewModes, type Interview } from '@/lib/server/interviews'
import { viewerTimeZone } from '@/lib/viewer-time-zone'
import { wallTime, zonedInterviewTime } from './interview-time'
import { type InterviewWords } from './interview-words'
import { useMarketSettings } from './use-market'

const MARKETS = ['Africa/Cairo', 'Asia/Riyadh']
const control =
  'h-11 w-full min-w-0 rounded-md border border-input bg-field px-3 text-base sm:text-sm'

/** A bordered list of names to tick, used for interviewers and candidates. */
export function PeopleChoice({
  legend,
  hint,
  name,
  people,
  chosen
}: {
  legend: string
  hint: string
  name: string
  people: ReadonlyArray<{ id: string; name: string }>
  chosen: ReadonlySet<string>
}) {
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="max-h-44 min-w-0 overflow-y-auto rounded-md border border-border px-3 py-1">
        {people.map((person) => (
          <Label
            key={person.id}
            className="flex min-h-11 min-w-0 items-center gap-3 font-normal"
          >
            <Checkbox
              name={name}
              value={person.id}
              defaultChecked={chosen.has(person.id)}
            />
            <bdi className="min-w-0 wrap-anywhere">{person.name}</bdi>
          </Label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * When, how and with whom: the same fields for a stage move and for the
 * interview form, read by `readInterviewPlan`. The time is wall-clock time in
 * the chosen zone, with the viewer's own time beside it when they differ.
 */
export function InterviewFields({
  workspaceSlug,
  ar,
  t,
  interviewers,
  current
}: {
  workspaceSlug: string
  ar: boolean
  t: InterviewWords
  interviewers: ReadonlyArray<{ id: string; name: string }>
  /** The interview being edited. */
  current?: Interview | undefined
}) {
  const id = useId()
  const viewerZone = viewerTimeZone()
  const market = useMarketSettings(workspaceSlug).data
  const [picked, setPicked] = useState<string>()
  // A new interview starts in the company's default country.
  const companyZone = market?.markets[market.home].timeZone
  const zone = picked ?? current?.timeZone ?? companyZone ?? viewerZone
  const [time, setTime] = useState(
    current ? wallTime(current.startsAt, current.timeZone) : ''
  )
  const zones = [
    ...new Set([viewerZone, ...MARKETS, ...(current ? [current.timeZone] : [])])
  ]
  const startsAt = time && zone !== viewerZone ? zonedInterviewTime(time, zone) : null
  const minutes = current
    ? (Date.parse(current.endsAt) - Date.parse(current.startsAt)) / 60_000
    : 30
  // Someone already on the interview stays listed after losing access.
  const people = [
    ...interviewers,
    ...(current?.interviewers ?? []).flatMap((member) =>
      interviewers.some((person) => person.id === member.memberId)
        ? []
        : [{ id: member.memberId, name: member.name }]
    )
  ]
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-time`}>
          <span>
            {t.time} <bdi>{zone}</bdi>
          </span>
        </Label>
        <Input
          id={`${id}-time`}
          name="stage-time"
          type="datetime-local"
          data-autofocus=""
          required
          value={time}
          onChange={(event) => setTime(event.target.value)}
        />
        {startsAt && (
          <p className="text-xs text-muted-foreground">
            {t.yours}{' '}
            <bdi>
              {new Date(startsAt).toLocaleString(ar ? 'ar' : 'en', {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: viewerZone
              })}
            </bdi>
          </p>
        )}
      </div>
      <Label className="grid gap-1.5">
        <span>{t.zone}</span>
        <select
          name="stage-zone"
          className={control}
          value={zone}
          onChange={(event) => setPicked(event.target.value)}
        >
          {zones.map((item) => (
            <option key={item} value={item}>
              {item === viewerZone ? t.viewerZone(item) : item}
            </option>
          ))}
        </select>
      </Label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label className="grid gap-1.5">
          <span>{t.duration}</span>
          <Input
            name="stage-minutes"
            type="number"
            inputMode="numeric"
            min={5}
            max={480}
            step={5}
            defaultValue={minutes}
            required
          />
        </Label>
        <Label className="grid gap-1.5">
          <span>{t.mode}</span>
          <select
            name="stage-mode"
            className={control}
            defaultValue={current?.mode ?? 'in_person'}
          >
            {interviewModes.map((mode) => (
              <option key={mode} value={mode}>
                {t.modes[mode]}
              </option>
            ))}
          </select>
        </Label>
      </div>
      {people.length > 0 && (
        <PeopleChoice
          legend={t.interviewers}
          hint={t.interviewersHint}
          name="stage-interviewer"
          people={people}
          chosen={new Set(current?.interviewers.map((member) => member.memberId))}
        />
      )}
      <Label className="grid gap-1.5">
        <span>{t.details}</span>
        <Textarea
          name="stage-details"
          dir="auto"
          maxLength={2000}
          defaultValue={current?.details}
        />
      </Label>
    </>
  )
}
