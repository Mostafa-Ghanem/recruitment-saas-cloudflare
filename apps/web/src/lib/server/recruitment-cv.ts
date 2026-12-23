import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

const Input = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString,
  action: Schema.Literals(['status', 'upload', 'rescan', 'download', 'delete']),
  cv: Schema.String
})
export type CvInput = typeof Input.Type
export type CvStatus = 'none' | 'pending' | 'clean' | 'rejected'
export const manageCv = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Input))
  .handler(async ({ data }) => {
    const { handleCv } = await import('./recruitment-cv.effects')
    return handleCv(data)
  })
