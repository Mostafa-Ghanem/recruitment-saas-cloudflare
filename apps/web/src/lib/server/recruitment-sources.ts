import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

export type RecruitmentSource = {
  source: string
  campaign: string
  applications: number
  interviewing: number
  hired: number
  rejected: number
}

const SourceInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  page: Schema.Number
})

export const loadRecruitmentSources = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(SourceInput))
  .handler(async ({ data }) => {
    const { readRecruitmentSources } = await import('./recruitment-sources.effects')
    return readRecruitmentSources(data.workspaceSlug, data.page)
  })
