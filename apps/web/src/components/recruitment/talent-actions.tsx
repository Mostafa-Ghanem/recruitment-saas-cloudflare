import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { rejectReasons, type RejectReason } from '@/lib/server/recruitment'
import {
  bulkStages,
  type BulkAction,
  type BulkStage,
  type TalentData,
  type TalentRow
} from '@/lib/server/talent'
import { importField } from './candidate-import-words'
import { stageActionWords } from './stage-action-words'
import { JobSelect } from './talent-job-select'
import { talentWords } from './talent-words'

/** What can be done with the selected records. Each one previews first. */
export function TalentActions({
  pool,
  jobs,
  chosen,
  busy,
  listed,
  ar,
  onPreview,
  onExport
}: {
  pool: boolean
  jobs: TalentData['jobs']
  chosen: ReadonlyArray<TalentRow>
  busy: boolean
  listed: number
  ar: boolean
  onPreview: (action: BulkAction, ids: Array<string>) => void
  onExport: () => void
}) {
  const t = ar ? talentWords.ar : talentWords.en
  const words = ar ? stageActionWords.ar : stageActionWords.en
  const [target, setTarget] = useState<BulkStage>('screening')
  const [reason, setReason] = useState<RejectReason | ''>('')
  const [note, setNote] = useState('')
  const [inviteJob, setInviteJob] = useState('')
  const candidateIds = [...new Set(chosen.map((row) => row.candidate_id))]
  return (
    <div className="flex flex-wrap items-end gap-2">
      {pool ? (
        <>
          <JobSelect
            name="talent-invite-job"
            label={t.inviteJob}
            value={inviteJob}
            empty={t.chooseJob}
            jobs={jobs.filter((job) => job.status === 'published')}
            onChange={setInviteJob}
          />
          <Button
            type="button"
            disabled={busy || !chosen.length || !inviteJob}
            onClick={() =>
              onPreview({ kind: 'invite', jobId: inviteJob }, candidateIds)
            }
          >
            {t.invite}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !chosen.length}
            onClick={() => onPreview({ kind: 'unpool' }, candidateIds)}
          >
            {t.removePool}
          </Button>
        </>
      ) : (
        <>
          <Label className="grid min-w-0 gap-1 text-sm">
            {t.moveTo}
            <select
              name="talent-target"
              className={importField}
              value={target}
              onChange={(event) => {
                const next = bulkStages.find((stage) => stage === event.target.value)
                setTarget(next ?? target)
              }}
            >
              {bulkStages.map((stage) => (
                <option key={stage} value={stage}>
                  {t.stages[stage]}
                </option>
              ))}
            </select>
          </Label>
          {target === 'rejected' && (
            <>
              <Label className="grid min-w-0 gap-1 text-sm">
                {words.reason}
                <select
                  name="talent-reason"
                  className={importField}
                  value={reason}
                  onChange={(event) =>
                    setReason(
                      rejectReasons.find((item) => item === event.target.value) ?? ''
                    )
                  }
                >
                  <option value="">
                    {(ar ? stageActionWords.ar : stageActionWords.en).chooseReason}
                  </option>
                  {rejectReasons.map((item) => (
                    <option key={item} value={item}>
                      {words.reasons[item]}
                    </option>
                  ))}
                </select>
              </Label>
              {reason === 'other' && (
                <Label className="grid min-w-0 gap-1 text-sm">
                  {words.noteRequired}
                  <Input
                    name="talent-note"
                    maxLength={500}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </Label>
              )}
            </>
          )}
          <Button
            type="button"
            disabled={
              busy ||
              !chosen.length ||
              (target === 'rejected' &&
                (!reason || (reason === 'other' && !note.trim())))
            }
            onClick={() =>
              onPreview(
                {
                  kind: 'move',
                  stage: target,
                  reason: target === 'rejected' && reason ? reason : null,
                  note: target === 'rejected' ? note : ''
                },
                chosen.map((row) => row.id)
              )
            }
          >
            {t.move}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !chosen.length}
            onClick={() => onPreview({ kind: 'pool' }, candidateIds)}
          >
            {t.addPool}
          </Button>
        </>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={busy || !listed}
        onClick={onExport}
      >
        {chosen.length ? t.exportSelected(chosen.length) : t.exportAll}
      </Button>
    </div>
  )
}
