import { Label } from '@/components/ui/label'
import { type TalentData } from '@/lib/server/talent'
import { importField } from './candidate-import-words'

export function JobSelect({
  label,
  value,
  empty,
  jobs,
  name,
  onChange
}: {
  label: string
  value: string
  empty: string
  jobs: TalentData['jobs']
  name: string
  onChange: (value: string) => void
}) {
  return (
    <Label className="grid min-w-0 gap-1">
      {label}
      <select
        name={name}
        className={importField}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{empty}</option>
        {jobs.map((job) => (
          <option key={job.id} value={job.id}>
            {job.title}
          </option>
        ))}
      </select>
    </Label>
  )
}
