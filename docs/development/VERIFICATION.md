# Verification register

Baseline 132cd4a, recovered archives. This is independent partial audit, not production acceptance.

| Check | Evidence type | Result |
|---|---|---|
| ZIP integrity and required deliverables | Archive inspection | Received, source ZIP has no Git history; source export documents sanitization |
| Material sums including configured tax and shop/install hours | Independent Python arithmetic, 10 estimates | 10/10 match within $0.01 / 0.01 hours |
| Bottom panel widths and depths | Independent arithmetic on eligible cabinet rows, based on nominal plywood/dado convention | 38/38 match, excluded custom/overridden cases; physical fit unverified |
| Gross sheet area | Independent bound using cutlist and stock sizes | 18/18 sufficient area; not nesting proof, no kerf/layout verification |
| Rough board feet | Independent component arithmetic (lumber only, before waste) | buffet 42.6412, table+bench 76.2977, bed 91.4931, dresser 88.7213; component completeness fails for several |
| Mudroom rectangular collision | Independent same-wall interval check | Four overlaps each in 04 and 10; software reports them |
| Mudroom collision after CS-608 (implementer rerun) | `python3 -I verify-benchmarks.py review-build/benchmarks` on regenerated 01/04/10 | No same-wall collisions in any benchmark. Arithmetic passes 10/10. Bottom panels 38/38. 01 reports 0 hardware problems. Negative fixtures held: 1, 4 and 4 blocks. |
| Inset cabinet B1 width | Prior independent calculation from input | 27-in opening, 26 13/16 front, 26 3/8 box; not hardware fit proof |
| Dresser components and hardware / bed supports | Source and CSV review | CS-601–604 open |
| Release / pricing controls | Source inspection; then implementer tests on `sprint/release-integrity` (2026-11-28) | CS-606, CS-608 and CS-609 fixed by the implementer, not yet independently verified. `npm run check:release`: 41 passed, 0 failed. These cover incompatible hardware against a missing price, other rooms and alternatives, colliding cases against trim, and stale against current approvals, with every other release prerequisite met in simulation. Pricing standards unchanged. |
| Presentation PDFs | Rendered and visually inspected all 11 pages | Legible sample layouts, no obvious clipping at overview scale; sparse covers, scope-heavy sample. Furniture types/materials corrected in examples; no photorealistic image proof |
| Phase 5 portal simulation | Prior independent review of version 316 | Selected signing/choices/approval/isolation-related display tests; not Phase 6 retest |
| Phase 6 suites | Author report only (`reference/reported-test-results.md`) | Reported passes; not independently rerun |
| Phase 6 browser UI, portal interactions and continuous workflows | Not independently verified | Local-file browser restriction in earlier review; 2D build provided, not accepted |
| Drawing QA, scale, dimension completeness, template options | Author report and exports | Independent full sheet-by-sheet inspection and actual 100% prints pending |
| Nesting, CNC machining, hardware model fit | Not verified | Need independent placement/kerf tests and actual machine/vendor specs |
| Financial/business workflow | Earlier read-only QuickBooks connection verified separately | Phase 6 business workflows and source data reconciliation not accepted; no live writes |
| Real Dropbox backup/restore and concurrent saves | Not verified | Sandbox/owner test needed |
| Real GPU, cancellation, tablet, phone, APNs | Not verified | Owner hardware; native iPhone compilation separate |

See benchmark-results.csv and bottom-panel-checks.csv for reproducible calculations. `verify-benchmarks.py` makes no application calls and does not regenerate expected values from implementation functions. Bounds are necessary checks only. All ten cases inspected at export level; this is not exhaustive dimensional verification.

## Implementer run, sprint/release-integrity (2026-11-28)

Base 132cd4a, docs 7a7880b, code ae6b490..416e2ae. Targeted suites only, per CURRENT-SPRINT.md:

| Command | Result |
|---|---|
| `npm run check:release` (new) | 41 passed, 0 failed |
| `npm run test` | All model checks passed |
| `npm run check:design` | All 72 passed |
| `npm run check:audit` | All 100 passed |
| `npm run check:drawings` | All 43 passed |
| `npm run check:phase4` | All 93 passed |
| `npm run check:phase5` | All 76 passed |
| `npm run check:phase6` | All 54 passed |
| `npm run check:portal5` | All 46 passed (45 before, plus one stale-set check) |
| `npx tsc --noEmit -p .` | Clean |

Not run in this sprint: browser suites, `rehearsal` and `review:check`. Benchmark prices changed only because the fixtures changed: 01 is $2,820 → $2,860 (Clip Top hinges now priced), 04 is $9,450 → $8,450 (33" benches), and 10 is $48,600 → $47,390 (30" mudroom benches). No pricing setting was changed.
