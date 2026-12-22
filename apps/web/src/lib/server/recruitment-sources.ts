import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { ReportFilters } from './recruitment-report'

export type RecruitmentSource = {
  source: string
  campaign: string
  applications: number
  interviewing: number
  hired: number
  rejected: number
  /** Whether spend is recorded for this campaign inside the period. */
  spend: 0 | 1
}

const SourceInput = Schema.Struct({ ...ReportFilters.fields, page: Schema.Number })
export type SourceInput = typeof SourceInput.Type

export const loadRecruitmentSources = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(SourceInput))
  .handler(async ({ data }) => {
    const { readRecruitmentSources } = await import('./recruitment-sources.effects')
    return readRecruitmentSources(data)
  })
