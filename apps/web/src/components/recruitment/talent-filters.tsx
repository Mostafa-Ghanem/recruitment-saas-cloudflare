import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  removeTalentFilterServerFn,
  saveTalentFilterServerFn,
  type TalentData,
  type TalentFilter
} from '@/lib/server/talent'
import { importField } from './candidate-import-words'
import { JobSelect } from './talent-job-select'
import { type talentWords } from './talent-words'

export function TalentFilters({
  workspaceSlug,
  filter,
  jobs,
  saved,
  busy,
  t,
  onShow,
  attempt,
  reload
}: {
  workspaceSlug: string
  filter: TalentFilter
  jobs: TalentData['jobs']
  saved: TalentData['saved']
  busy: boolean
  t: (typeof talentWords)['en']
  onShow: (next: TalentFilter) => void
  attempt: (task: () => Promise<void>) => Promise<void>
  reload: () => Promise<void>
}) {
  const [savedId, setSavedId] = useState('')
  const [name, setName] = useState('')
  const pool = filter.list === 'pool'
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Label className="grid min-w-0 gap-1 text-sm">
          {t.search}
          <Input
            name="talent-search"
            maxLength={150}
            value={filter.search}
            onChange={(event) => onShow({ ...filter, search: event.target.value })}
          />
        </Label>
        <JobSelect
          name="talent-job"
          label={t.job}
          value={filter.jobId}
          empty={t.every}
          jobs={jobs}
          onChange={(jobId) => onShow({ ...filter, jobId })}
        />
        {!pool && (
          <Label className="grid min-w-0 gap-1 text-sm">
            {t.stage}
            <select
              name="talent-stage"
              className={importField}
              value={filter.stage}
              onChange={(event) => onShow({ ...filter, stage: event.target.value })}
            >
              <option value="">{t.every}</option>
              {Object.entries(t.stages).map(([stage, label]) => (
                <option key={stage} value={stage}>
                  {label}
                </option>
              ))}
            </select>
          </Label>
        )}
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void attempt(async () => {
            await saveTalentFilterServerFn({
              data: { workspaceSlug, ...filter, name }
            })
            setName('')
            await reload()
          })
        }}
      >
        <Label className="grid min-w-0 gap-1 text-sm">
          {t.saved}
          <select
            name="talent-saved"
            className={importField}
            value={savedId}
            onChange={(event) => {
              setSavedId(event.target.value)
              const found = saved.find((item) => item.id === event.target.value)
              if (found) {
                const { list, search, stage, jobId } = found
                onShow({ list, search, stage, jobId })
              }
            }}
          >
            <option value="">{t.chooseSaved}</option>
            {saved.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Label>
        {saved.some((item) => item.id === savedId) && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void attempt(async () => {
                await removeTalentFilterServerFn({
                  data: { workspaceSlug, id: savedId }
                })
                setSavedId('')
                await reload()
              })
            }
          >
            {t.remove}
          </Button>
        )}
        <Label className="grid min-w-0 gap-1 text-sm">
          {t.filterName}
          <Input
            name="talent-filter-name"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Label>
        <Button type="submit" variant="outline" disabled={busy || !name.trim()}>
          {t.save}
        </Button>
      </form>
    </>
  )
}
