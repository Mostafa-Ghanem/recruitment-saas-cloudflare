# HireFlow ATS — implementation status

See [the current Cloud handoff](../../CLOUD_HANDOFF_AR.md) for the live staging environment and remaining work. The baseline at the end of this file is historical.

## 2026-12-12 development build

Use the repository migration runner with an isolated D1 database. Apply all migrations in order, including activities, CV metadata, offer links, employees and assignments. Never point the seed runner at customer data.

### Operating the module

1. Open /workspaces/{workspaceSlug}/recruitment as an owner or administrator. Create and publish a job with location and description. A job's public link opens its page in the company listing.
2. Assign an existing member one role. Recruiters administer all vacancies, applications, CVs, activities and reports. Managers evaluate applicants for their assigned jobs, one or several. Interviewers evaluate only the interview-stage applications of theirs. The latter two views omit contact details, CVs and the private timeline. Clearing one job leaves the others working. Owners and admins retain approval, assignment and intake controls.
3. Add applicants internally or configure optional public intake, HTTPS privacy URL, Turnstile and company consent. See [private CV setup](CV_STORAGE.md). Verify the external scanner with synthetic PDFs. PR previews deliberately omit intake providers.
4. Moving to interview, offer, hired or rejected asks for that stage's action first and saves both together; cancelling moves nothing. Interview and offer can be postponed to a date, and a rejection needs a reason. Other stages move in one step. A postponed move opens a follow-up due that day, owned by whoever moved it. Record named tests with a result and a maximum by hand; assignees never see them.
5. An interview has a round, a start and end, a mode, its candidates and its interviewers. Book it with the stage move, from the application or from the Calendar view (day and week, listed by day). One slot can hold several candidates of the same job. Times are stored in UTC with the interview's own zone; the viewer reads their own zone, and the interview's as well when the two differ. The database refuses a second interview for an interviewer in an overlapping slot, while back-to-back slots are allowed. Rescheduling and cancelling are kept in the application history, and a change made from an outdated screen is refused. Once an interview has started, a recruiter records for each candidate whether they attended; no answer stays "not recorded", and a recorded interview can no longer be moved or cancelled. Rejecting or withdrawing an application cancels its coming interviews; a group interview goes on for the others. Export the ICS or review the email draft in your mail client. Sending is manual.
6. Set up to ten evaluation criteria per job in the job's page. Each is scored 1–5 with an overall note, and the overall score is their rounded average; a job without criteria takes one 1–5 score. Changing the criteria leaves earlier evaluations as they were. Managers and interviewers see only their own evaluation, before and after they submit it. Recruiters and administrators see all of them.
7. The offer terms saved with the move are a draft. Generate a link and share it privately. The latest link expires in seven days. A reply records a decision once. This is a bearer link, not identity verification or an electronic signature. A new offer or leaving the offer stage invalidates the old link. Review the candidate response before changing the stage.
8. Mark the application hired, record one HR handoff, and approve the start date in Pending Hires. Approval copies approved fields once per candidate per workspace into an independent employee file. Track documents, account access and orientation there.
9. Review current stage counts by source and campaign. Counts represent present outcomes, not historical funnel events.

### Repeatable checks

Run from the root with the pinned toolchain. Local verification used Node 24.19.0. Run all nine synthetic checks with `pnpm run test:recruitment` or run individual commands below.

```sh
node tools/recruitment-db-smoke.mjs
node scripts/public-careers-smoke.mjs
node scripts/recruitment-access-smoke.mjs
node scripts/recruitment-cv-smoke.mjs
node scripts/recruitment-employees-smoke.mjs
node scripts/recruitment-hiring-smoke.mjs
node scripts/recruitment-offers-smoke.mjs
node scripts/recruitment-search-smoke.mjs
node scripts/recruitment-sources-smoke.mjs
```

Local smoke tests use SQLite and provider adapters. A mobile Chrome check of the built app covered the unknown-company page, language switch and sign-in redirect. Before real intake, verify authenticated flows on isolated staging D1, private R2, scanner, Turnstile, retention and deletion, backup restoration, deployment settings and privacy terms. No live integration or deployment is implied.

## Historical baseline (2026-11-02)

**Branch:** `develop/recruitment-saas` — **Draft PR #1**. Full SaaS app is **NOT** deployed or ready for production PII.

## What is actually implemented in source

- Better Auth workspace-gated recruiter overview for company owner/admin at `/workspaces/{workspaceSlug}/recruitment`.
- D1 jobs, candidates, applications and published careers. Workspace-scoped constraints and permissions.
- Arabic-first RTL / English recruitment views; jobs and candidate management, stage filters, actionable attention counts, server-accurate company/job statistics.
- Publish/unpublish/close with publish validation (location and meaningful job description; drafts stay easy).
- Internal candidate reuse/duplicate reduction, unique job/candidate database constraint and clear already-applied response.
- **New P0:** public no-account application form at `/careers/{workspaceSlug}` when all protection conditions are satisfied:
  - Company opt-in + HTTPS privacy policy URL.
  - `RECRUITMENT_PUBLIC_APPLY_ENABLED=true` and Turnstile keys provided on that deployment.
  - Server-side Turnstile verification, origin check, per-IP throttling, minimal contact fields, idempotent UUID submit key, D1 transactional candidate/application/stage-history creation, campaign UTMs.
- Authenticated stage history timeline, changing stage records actor/time; scoped query never accepts a client tenant ID.
- `noindex` on incomplete career/demo pages.
- Smoke coverage: `node tools/recruitment-db-smoke.mjs` PASS with real SQLite constraints; synthetic D1 preview database migration and unique/transition checks PASS.

**Important:** public intake is **fail-closed by default** and is **not active** in the existing demo, which remains a browser-only UX simulation with synthetic data. Candidate PII must NOT be entered in that demo.

## Remaining required before a real pilot

1. Full `pnpm run check`, `pnpm run build`, and E2E on the upstream Node `^26.13.0` toolchain, using CI runner with adequate memory. Not yet achieved (prior sandbox install killed exit 137; remote syntax-only scan is not a full build).
2. Deploy isolated authenticated SaaS Staging (not the standalone UX Worker), configure Auth/D1/Turnstile and execute real end-to-end test with synthetic users.
3. Private R2 CV upload, validation, malware scanning, private retrieval and deletion — currently **not implemented**.
4. Scoped Recruiter/Interviewer roles, scheduling, feedback, error and keyboard/mobile E2E, and server-side pagination.
5. PDPL privacy/retention/deletion/subject-rights, data-processing and cross-border assessment, backup restore test, monitoring, incident response and rate-limit table expiration cleanup.
6. Source/UTM reporting and integrations, self-onboarding, subscriptions and customer support for commercial V1.

## References

- [Full product, friction, security and release audit](PRODUCT_AUDIT_UX_SECURITY_ROADMAP_AR.md)
- [P0 actual delivery and test evidence](P0_IMPLEMENTATION_REPORT_AR.md)
- [Standalone Workers UX demo](../../preview/README.md)

## CI & release instructions

Do not merge or enable real public intake until release blockers pass. Treat this branch as a draft feature branch, keep the existing app and personal Cloudflare resources untouched, and only use synthetic data in staging.

## Arabic and English display language

The app supports Arabic (RTL) and English (LTR). In this staging build, set `VITE_HIREFLOW_PRIVATE=true` when building the web client to hide unavailable sign-up and email actions. This presentation setting does not enforce server access. Keep the staging registration restrictions in the Worker.

A language explicitly selected on this browser takes priority over the stored account preference. A signed-in switch also saves the preference for the account. Careers, interview reviews and the recruitment dashboard use the same locale runtime as the sign-in page. Job descriptions, names and other user-entered content keep their original language. Rebuild both server and client together and check their asset paths before deploying.
