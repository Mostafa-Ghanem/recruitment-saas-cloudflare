import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

export type PublicRecruitmentJob = {
  id: string
  title: string
  department: string
  location: string
  employment_type: string
  description: string
  created_at: string
}

export type PublicCareersData = {
  company: string
  slug: string
  totalJobs: number
  page: number
  pageCount: number
  jobs: Array<PublicRecruitmentJob>
  applicationConfig: {
    cvEnabled: boolean
    enabled: boolean
    siteKey: string
    privacyPolicyUrl: string
    /** The company's retention period; `null` while none is set. */
    retentionMonths: number | null
  }
}

const CareersInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  page: Schema.Int.check(Schema.isGreaterThan(0))
})
export type PublicCareersInput = typeof CareersInput.Type

export const publicCareersServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(CareersInput))
  .handler(async ({ data }): Promise<PublicCareersData> => {
    const { loadPublicCareersHandler } = await import('./public-careers.effects')
    return loadPublicCareersHandler(data)
  })
