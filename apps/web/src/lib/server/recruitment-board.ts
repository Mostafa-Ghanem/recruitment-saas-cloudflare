import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { type RecruitmentApplication } from './recruitment'

export type BoardColumn = {
  stage: string
  rows: Array<RecruitmentApplication>
  more: boolean
  total: number
}

const ColumnInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  stage: Schema.NonEmptyString,
  search: Schema.String,
  page: Schema.Number
})

export const loadRecruitmentBoardColumnServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ColumnInput))
  .handler(async ({ data }): Promise<BoardColumn> => {
    const { loadRecruitmentBoardColumnHandler } =
      await import('./recruitment-board.effects')
    return loadRecruitmentBoardColumnHandler(data)
  })
