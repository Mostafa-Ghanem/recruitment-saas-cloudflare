# HireFlow remote handoff for Claude Duet

17 December 2026. Start from the workflow branch in a fresh Linux checkout. This document lives on a separate branch. The application uses Cloudflare Workers, D1 and R2.

## Open pull requests

GitHub reported every PR mergeable individually via `gh pr view`. Counts include duplicate jobs. All skipped jobs concern preview or deployment. Recheck before integration.

| PR | Head | Target | Passed / failed / skipped | Scope |
|---|---|---|---|---|
| [#1](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/1) draft | [develop/recruitment-saas](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/develop/recruitment-saas) `d8d0082d` | master | 14 / 0 / 3 | Recruitment foundation |
| [#2](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/2) draft | [codex/recruitment-workflow](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/codex/recruitment-workflow) `8c1d13cd` | develop/recruitment-saas | 13 / 0 / 3 | Integration |
| [#3](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/3) open | [codex/recruitment-cf-cost](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/codex/recruitment-cf-cost) `657ce399` | codex/recruitment-workflow | 13 / 0 / 3 | Sampling, D1 indexes and CV lifecycle |
| [#4](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/4) open | [codex/recruitment-cf-cache](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/codex/recruitment-cf-cache) `3db1bb15` | codex/recruitment-workflow | 14 / 0 / 3 | Public careers edge cache |
| [#5](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/5) open | [Mostafa-Ghanem/hireflow-a11y-audit](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/Mostafa-Ghanem/hireflow-a11y-audit) `6e583e32` | codex/recruitment-workflow | 14 / 0 / 3 | Dialog focus and accessibility audit |
| [#6](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/6) open | [codex/recruitment-2d7](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/codex/recruitment-2d7) `29611511` | codex/recruitment-workflow | 10 / 3 / 3 | Settings, team and roles |
| [#7](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/pull/7) open | [codex/recruitment-2d8](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/codex/recruitment-2d8) `a365fa66` | codex/recruitment-workflow | 13 / 0 / 3 | Quality baseline and single-writer D1 |

**#6 is blocked** by [e2e-shards (1)](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/actions/runs/49793505731/job/153406863362), [e2e-shards (2)](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/actions/runs/49793505731/job/153406863510), [e2e](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/actions/runs/49793505731/job/153416345818). Inspect the failed steps with `gh pr checks 6` and `gh run view RUN_ID --log-failed`. The checkbox locator and revoke-write wait already landed. Check for hydration timing in responsive-shell and verify the actual failure before editing.

## Recovery branches

These are independent historical snapshots. Use the PR heads above for active development. Applying the snapshots together would duplicate changes.

- [integration-5](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/snapshot/hireflow-20261217-integration-5) at `b4f43bb2` from `8c1d13cd`. Existing local integration of #5 alone, recovered from the reflog.
- [integration-6](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/snapshot/hireflow-20261217-integration-6) at `7eb018de` from `8c1d13cd`. Existing local integration of #6 alone. Neither integration includes the other.
- [settings](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/snapshot/hireflow-20261217-settings) at `0e3e9685` from `22e0da80`. Earlier 2D.7 working files before subsequent workflow and #6 fixes.
- [quality](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/snapshot/hireflow-20261217-quality) at `4f4f8313` from `66527c9f`. Pre-format 2D.8 stash including the untracked bridge. Prefer #7 for the tested implementation.
- [audit](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/tree/snapshot/hireflow-20261217-audit) at `f2ceb41f` from `6e583e32`. Exploratory Playwright audit and probe. The Axe import now uses @axe-core/playwright. Supply the package in a disposable checkout and consult the archived config examples in #5. Machine configs are omitted.

The 2A and 2C changes already match the files in workflow commits `87aca026` and `f74786cd`. No local runtime data is needed.

## Remote setup and verification

Use Vite+ and the pinned Node 26 runtime. Read [AGENTS.md](AGENTS.md), [setup](docs/setup.md) and [older risks](CLOUD_HANDOFF_AR.md). Leave optional providers unset. Keep credentials and candidate data out of Git.

```bash
git clone --branch codex/recruitment-workflow https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare.git
cd recruitment-saas-cloudflare
vp install
cp .env.example .env
pnpm -C apps/web exec playwright install --with-deps chromium firefox webkit
pnpm run check
pnpm -C apps/web exec playwright test 'e2e/recruitment-.*spec.ts' e2e/workspace-navigation.spec.ts --project=chromium --workers=2
```

Use `pnpm run dev` for interactive work. Run heavy suites separately. Create a topic branch from the relevant remote head for fixes.

1. Resolve #6 first. Recheck all PR heads and CI. Once authorized, integrate #6, #5, #4, #3 and #7 in order, rerunning check and recruitment E2E after each. Review cache interactions in #4.
2. After #7, run the stress command below. Require five clean repetitions with parallel workers and zero SQLITE_BUSY errors. Verify CI covers that risk. The [quality report](https://github.com/Mostafa-Ghanem/recruitment-saas-cloudflare/blob/codex/recruitment-2d8/docs/recruitment/design-2d/PHASE_2D8_QUALITY_AR.md) recorded zero lock errors but intermittent board drag failures. Retain traces and record commands, counts and commit IDs.
3. Run `pnpm run validate` before PR handoff and confirm #2 stays green on the combined result. Keep the draft chain intact pending owner review.

```bash
pnpm -C apps/web exec playwright test 'e2e/recruitment-.*spec.ts' e2e/workspace-navigation.spec.ts --project=chromium --no-deps --workers=2 --repeat-each=5 --retries=0 --trace=retain-on-failure
```
