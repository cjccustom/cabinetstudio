# Progress and handoff

2026-11-28 — independent audit checkpoint. Recovered source/review ZIPs at 132cd4a; incremental bundle requires base 1f2f6b1; GitHub restriction unresolved as of previous access attempt. Complete history not recovered. Source archive is sanitized, not a deployable production clone.

Independent checks: 10/10 estimate arithmetic; 38/38 selected bottom dimensions; 18/18 gross sheet-area bounds; four furniture rough-board-foot sums; invalid mudroom geometry; furniture and release logic reviewed; two PDFs rendered (11 pages). Findings CS-601–610 open. No full test rerun, live integrations, browser acceptance, production changes, or deployment. Original Phase 6 author report and matrix retained as references.

Next: owner decides whether to commission CURRENT-SPRINT.md and chooses coding agent; preserve archives. Full acceptance still outstanding. Each future handoff append date, base/head, task IDs, exact commands/results, modified paths, unresolved risks, and next action. Do not rerun the whole historical roadmap on resume.

## 2026-11-28 — sprint CS-606 / CS-608 / CS-609 (production-release integrity)

- **Branch:** `sprint/release-integrity`. Base 132cd4a (Phase 6 working source, confirmed present). The development package is committed as 7a7880b.
- **Last safe commit:** the docs commit that records this entry (on top of 416e2ae). Nothing is pushed, merged or deployed; GitHub push is blocked by the account restriction and was not retried.
- **Commits:**
  - ae6b490 CS-606: incompatible hardware blocks the order and the release; benchmark 01 is Clip Top.
  - 86a702a CS-608: colliding cases block, end trim warns; corrected mudrooms; overlapping originals kept as negative fixtures.
  - e437182 CS-609: release tied to the current drawing set and revision; manual approvals record the set and document; history kept.
  - 416e2ae `check:release` suite (41) and the `review:negative` fixture export.
- **Changed files:**
  - `src/model/hardware.ts`, `src/model/quote.ts`, `src/model/validate.ts`, `src/model/layout.ts`, `src/model/release.ts`, `src/ui/Release.tsx`;
  - `scripts/review/benchmarks.ts`, `scripts/review/samples.ts`, `scripts/review/negative-fixtures.ts` (new);
  - `scripts/check-release.ts` (new), `scripts/check-portal5.ts`, `package.json`;
  - `docs/development/ISSUE-REGISTER.md`, `VERIFICATION.md`, `PROGRESS.md`.
- **Exact tests and results:**
  - `npm run check:release`: 41 passed, 0 failed.
  - `npm run test`: all model checks passed.
  - `check:design` 72, `check:audit` 100, `check:drawings` 43, `check:phase4` 93, `check:phase5` 76, `check:phase6` 54 and `check:portal5` 46: all passed.
  - `npx tsc --noEmit -p .`: clean.
  - `python3 -I docs/development/verify-benchmarks.py review-build/benchmarks`: arithmetic 10/10, bottoms 38/38, no same-wall collisions.
  - Not run: browser suites, `rehearsal`, `review:check`.
- **Fixtures:**
  - Regenerated only 01, 04 and 10 (`npm run review:benchmarks`). The other seven folders were restored, because only their random ids differed.
  - Negative fixtures are in `review-build/benchmarks/negative` (`npm run review:negative`): 1, 4 and 4 blocks. `review-build` is gitignored and is delivered in the archive.
- **Policy decision for the owner (CS-609):** a newer drawing set always needs a new approval, even if the fingerprint is unchanged. A legacy manual approval without a set version must be recorded again. The options are in ISSUE-REGISTER.md.
- **Risks:**
  - A job with a legacy manual approval and a published set will show "waiting on approval" until it's recorded again.
  - Live jobs that have Compact on frameless, or colliding cases, will now be blocked from ordering. This is intended.
- **Next action:** independent verification of CS-606, CS-608 and CS-609 against `check:release` and the fixtures. Then the owner decides the CS-609 policy and whether to merge. Do not deploy.
