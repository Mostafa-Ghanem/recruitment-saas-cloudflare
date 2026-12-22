import {
  findPerson,
  namesDiffer,
  readRow,
  type Person,
  type RowFields,
  type RowProblem
} from '@/lib/candidate-import'
import { type ImportMatch, type ImportRowResult } from '@/lib/server/candidate-import'
import { type ImportWords } from './candidate-import-words'

type Peer = { row: number; fullName: string }

/** One file row on its way from preview to the job. */
export type ImportLine = RowFields & {
  row: number
  status:
    | { kind: 'unchecked' }
    | { kind: 'invalid'; problem: RowProblem }
    | { kind: 'duplicate'; of: number }
    | { kind: 'new' | 'existing' | 'applied' | 'review' | 'added' }
  matches: Array<ImportMatch>
  /** Earlier rows of the file with the same phone and another name. */
  peers: Array<Peer>
  /** '' undecided, 'new', 'skip', 'row:<n>' or 'same:<candidate id>'. */
  choice: string
}

/** Finds invalid rows and repeats inside the file before asking the server. */
export function localLines(
  rows: ReadonlyArray<RowFields & { row: number }>
): Array<ImportLine> {
  const people: Array<Person & { row: number }> = []
  return rows.map((input) => {
    const read = readRow(input)
    const line = { ...input, matches: [], peers: [], choice: '' }
    if (!read.ok) {
      return { ...line, status: { kind: 'invalid', problem: read.problem } }
    }
    const { match, possible } = findPerson(read.fields, people)
    if (match) {
      return { ...line, status: { kind: 'duplicate', of: match.row } }
    }
    people.push({ ...read.fields, id: String(input.row), row: input.row })
    return {
      ...line,
      ...read.fields,
      peers: possible.map(({ row, fullName }) => ({ row, fullName })),
      status: { kind: 'unchecked' }
    }
  })
}

/** Applies the server's answer to a line. */
export function withResult(line: ImportLine, result: ImportRowResult): ImportLine {
  if (result.status === 'invalid') {
    return { ...line, status: { kind: 'invalid', problem: result.problem } }
  }
  // The server sees one request at a time; the file's own shared phones are
  // known only here.
  const undecided = result.status === 'new' && line.peers.length > 0
  return {
    ...line,
    matches: result.matches,
    status: { kind: undecided ? 'review' : result.status },
    choice: ''
  }
}

/** A row the user is asked about: a shared phone, or an email under another name. */
export function asksUser(line: ImportLine): boolean {
  const [match] = line.matches
  return (
    line.status.kind === 'review' ||
    (line.status.kind === 'existing' &&
      match !== undefined &&
      namesDiffer(match.fullName, line.fullName))
  )
}

export function isReady(line: ImportLine): boolean {
  if (line.status.kind === 'review') {
    return line.choice === 'new' || line.choice.startsWith('same:')
  }
  return ['new', 'existing'].includes(line.status.kind) && line.choice !== 'skip'
}

export function requestRow({ row, fullName, email, phone, choice }: ImportLine) {
  const fields = { row, fullName, email, phone }
  if (choice === 'new') {
    return { ...fields, decision: { kind: 'new' as const } }
  }
  return choice.startsWith('same:')
    ? { ...fields, decision: { kind: 'same' as const, candidateId: choice.slice(5) } }
    : fields
}

/** Why a row was not, or will not be, added; null when there is no reason. */
export function reasonFor(line: ImportLine, t: ImportWords): string | null {
  const { status } = line
  if (status.kind === 'invalid') {
    return t.reasons[status.problem]
  }
  if (status.kind === 'duplicate') {
    return t.duplicate(status.of)
  }
  if (status.kind === 'applied') {
    return t.alreadyApplied
  }
  if (line.choice === 'skip') {
    return t.skipped
  }
  if (line.choice.startsWith('row:')) {
    return t.duplicate(Number(line.choice.slice(4)))
  }
  return status.kind === 'review' && line.choice === '' ? t.noDecision : null
}
