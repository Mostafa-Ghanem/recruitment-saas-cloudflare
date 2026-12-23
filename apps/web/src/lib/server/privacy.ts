import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { type ErasureKind } from '../erasure-kinds'

/**
 * Processing terms, retention, deletion and data-subject requests, all for
 * administrators. Client-safe functions: D1 and R2 only in privacy.effects.ts.
 */
export type PrivacySettings = {
  termsAccepted: boolean
  termsAcceptedAt: string | null
  unsuccessfulMonths: number | null
  poolMonths: number | null
  responseDays: number | null
  revision: number
}
export type DataRequest = {
  id: string
  kind: 'access' | 'deletion'
  candidateId: string
  /** `null` once the person has been deleted. */
  name: string | null
  receivedOn: string
  dueOn: string | null
  status: 'open' | 'completed' | 'declined'
}
export type Person = { id: string; name: string; email: string; phone: string }
export type PrivacyData = {
  settings: PrivacySettings
  requests: Array<DataRequest>
}
export type Erasure = {
  name: string
  counts: Record<ErasureKind, number>
  /** A hired person's records move to the employee file and are kept. */
  blocked: boolean
  /** Changes when the person's records do; deletion needs the previewed one. */
  token: string
}
export type ErasureResult = 'done' | 'gone' | 'hired' | 'changed' | 'file_failed'
export type Expired = { id: string; name: string; closedOn: string; pooled: boolean }
export type ExpiredPreview = Expired & Pick<Erasure, 'counts' | 'token'>
export type RetentionPreview = {
  revision: number
  people: Array<ExpiredPreview>
  more: boolean
}
export type RetentionResult = { id: string; result: ErasureResult }

const scope = { workspaceSlug: Schema.NonEmptyString }
const Scope = Schema.Struct(scope)
const Months = Schema.NullOr(Schema.Int)
const RetentionInput = Schema.Struct({
  ...scope,
  unsuccessfulMonths: Months,
  poolMonths: Months,
  responseDays: Months,
  revision: Schema.Int,
  confirmed: Schema.Boolean
})
const RunRetentionInput = Schema.Struct({
  ...scope,
  revision: Schema.Int,
  /** The previewed people, each with the token the preview showed. */
  items: Schema.Array(
    Schema.Struct({ id: Schema.NonEmptyString, token: Schema.String })
  ),
  confirmed: Schema.Boolean
})
const SearchInput = Schema.Struct({ ...scope, search: Schema.String })
const OpenInput = Schema.Struct({
  ...scope,
  kind: Schema.Literals(['access', 'deletion']),
  candidateId: Schema.NonEmptyString,
  receivedOn: Schema.String
})
const request = { ...scope, requestId: Schema.NonEmptyString }
const RequestInput = Schema.Struct(request)
const VerifiedInput = Schema.Struct({ ...request, verified: Schema.Boolean })
const EraseInput = Schema.Struct({
  ...request,
  verified: Schema.Boolean,
  token: Schema.String
})
const DeclineInput = Schema.Struct({
  ...request,
  reason: Schema.Literals(['unverified', 'withdrawn', 'hired'])
})

export type RetentionInput = typeof RetentionInput.Type
export type RunRetentionInput = typeof RunRetentionInput.Type
export type SearchInput = typeof SearchInput.Type
export type OpenInput = typeof OpenInput.Type
export type RequestInput = typeof RequestInput.Type
export type VerifiedInput = typeof VerifiedInput.Type
export type EraseInput = typeof EraseInput.Type
export type DeclineInput = typeof DeclineInput.Type

export const loadPrivacyServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Scope))
  .handler(async ({ data }) => {
    const { load } = await import('./privacy.effects')
    return load(data.workspaceSlug)
  })
export const acceptTermsServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Scope))
  .handler(async ({ data }) => {
    const { acceptTerms } = await import('./privacy.effects')
    return acceptTerms(data.workspaceSlug)
  })
export const saveRetentionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RetentionInput))
  .handler(async ({ data }) => {
    const { saveRetention } = await import('./privacy.effects')
    return saveRetention(data)
  })
export const previewRetentionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Scope))
  .handler(async ({ data }) => {
    const { previewRetention } = await import('./privacy.effects')
    return previewRetention(data.workspaceSlug)
  })
export const runRetentionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RunRetentionInput))
  .handler(async ({ data }) => {
    const { runRetention } = await import('./privacy.effects')
    return runRetention(data)
  })
export const findPeopleServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SearchInput))
  .handler(async ({ data }) => {
    const { findPeople } = await import('./privacy.effects')
    return findPeople(data)
  })
export const openRequestServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(OpenInput))
  .handler(async ({ data }) => {
    const { openRequest } = await import('./privacy.effects')
    return openRequest(data)
  })
export const previewErasureServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RequestInput))
  .handler(async ({ data }) => {
    const { previewErasure } = await import('./privacy.effects')
    return previewErasure(data)
  })
export const runErasureServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(EraseInput))
  .handler(async ({ data }) => {
    const { runErasure } = await import('./privacy.effects')
    return runErasure(data)
  })
export const exportPersonServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(VerifiedInput))
  .handler(async ({ data }) => {
    const { exportPerson } = await import('./privacy.effects')
    return exportPerson(data)
  })
export const completeAccessServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(VerifiedInput))
  .handler(async ({ data }) => {
    const { completeAccess } = await import('./privacy.effects')
    return completeAccess(data)
  })
export const declineRequestServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(DeclineInput))
  .handler(async ({ data }) => {
    const { declineRequest } = await import('./privacy.effects')
    return declineRequest(data)
  })
