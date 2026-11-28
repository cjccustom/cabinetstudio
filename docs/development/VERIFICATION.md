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
| Inset cabinet B1 width | Prior independent calculation from input | 27-in opening, 26 13/16 front, 26 3/8 box; not hardware fit proof |
| Dresser components and hardware / bed supports | Source and CSV review | CS-601–604 open |
| Release / pricing controls | Source inspection | CS-606, CS-609 open; dynamic reproduction pending |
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
