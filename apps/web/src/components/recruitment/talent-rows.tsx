import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { type TalentRow } from '@/lib/server/talent'
import { type talentWords } from './talent-words'

export function TalentRows({
  rows,
  more,
  pool,
  selected,
  t,
  onSelect
}: {
  rows: ReadonlyArray<TalentRow>
  more: boolean
  pool: boolean
  selected: ReadonlySet<string>
  t: (typeof talentWords)['en']
  onSelect: (next: ReadonlySet<string>) => void
}) {
  const chosen = rows.filter((row) => selected.has(row.id)).length
  const stages = new Map(Object.entries(t.stages))
  return (
    <div className="grid gap-2">
      <Label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <Checkbox
          checked={chosen === rows.length}
          onCheckedChange={(all) =>
            onSelect(new Set(all ? rows.map((row) => row.id) : []))
          }
        />
        {t.selectAll}
        <output>{t.selected(chosen)}</output>
      </Label>
      <ul className="grid max-h-96 overflow-y-auto rounded-xl border">
        {rows.map((row) => (
          <li key={row.id} className="border-b border-border/70 last:border-b-0">
            <Label className="flex min-h-11 items-start gap-3 p-3">
              <Checkbox
                checked={selected.has(row.id)}
                onCheckedChange={(checked) => {
                  const next = new Set(selected)
                  if (checked) {
                    next.add(row.id)
                  } else {
                    next.delete(row.id)
                  }
                  onSelect(next)
                }}
              />
              <span className="grid min-w-0 justify-items-start gap-0.5 text-sm wrap-anywhere">
                <bdi className="font-medium">{row.full_name}</bdi>
                <span className="text-muted-foreground">
                  {[row.job_title, stages.get(row.stage)].filter(Boolean).join(' · ')}
                </span>
                <bdi dir="ltr" className="text-muted-foreground">
                  {row.phone || row.email}
                </bdi>
                {!pool && row.in_pool === 1 && <span>{t.inPool}</span>}
                {row.invited_to && (
                  <span>
                    {t.invitedTo}: <bdi>{row.invited_to}</bdi>
                  </span>
                )}
              </span>
            </Label>
          </li>
        ))}
      </ul>
      {more && <p className="text-xs text-muted-foreground">{t.more}</p>}
    </div>
  )
}
