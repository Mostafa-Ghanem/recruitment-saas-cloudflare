import { readFileSync } from 'node:fs'

const migration = new URL(
  '../packages/db/migrations/20261222500000_recruitment_interviews/migration.sql',
  import.meta.url
)

/**
 * Gives every seeded interview entry its interview, with the statements that
 * converted the entries of existing companies. Fixtures then need one insert.
 */
export const bookSeededInterviewsSql = readFileSync(migration, 'utf8')
  .split('--> statement-breakpoint')
  .filter((statement) => statement.includes('interview_id IS NULL;'))
  .join('\n')
