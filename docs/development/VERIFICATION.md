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
| Dresser components and hardware / bed supports | Source and CSV review; then implementer checks on `sprint/furniture-components` (2026-11-29) | CS-601 and CS-602 fixed by the implementer, not yet independently verified. `verify-furniture.py` (inputs only, no app code) passes 10/10 on the regenerated 06 and 09, and finds 4 failures on the previous outputs (dresser fronts and knobs, buffet knobs and hinges). CS-601 and CS-602 provisionally accepted by the independent review. CS-603 and CS-604 fixed by the implementer (6.1c): `verify-construction.py` (inputs only) passes 31/31 on the regenerated 06, 08 and 09, and fails 30 on the 41a9eb1 outputs. |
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

## Implementer run, sprint/furniture-components (2026-11-29)

Base 0e0151f; code 5836fe2 (CS-601), 42f681b (CS-602), ee9e2f9 (tests and verifier). Targeted suites only:

| Command | Result |
|---|---|
| `npm run check:furniture` (new) | 40 passed, 0 failed |
| `python3 -I docs/development/verify-furniture.py review-build/benchmarks` | 10/10 pass (06, 09); 4 fail on the 0e0151f outputs |
| `python3 -I docs/development/verify-benchmarks.py review-build/benchmarks` | Arithmetic 10/10, bottoms 38/38, no collisions; rough BF buffet 42.6412 → 38.7167, dresser 88.7213 → 85.38 |
| Estimates against 0e0151f (dresser, buffet, chest, media, nightstand, inset dresser, two beds), priced as signed | 8/8 identical, field by field |
| `npm run test` | All model checks passed (four older checks now sum across sizes; one label corrected from 20" to 24") |
| `check:design` / `check:audit` / `check:drawings` | 72 / 100 / 43 passed |
| `check:phase4` / `check:phase5` / `check:phase6` / `check:release` | 93 / 76 / 54 / 41 passed |
| `npx tsc --noEmit -p .` | Clean, at head and at 5836fe2 alone |

- **Regenerated:** only 06 and 09. The others differed only in random ids or floating-point SVG noise, and were restored.
- **Prices changed only on new estimates:** 09 went from $8,870 to $8,430, because drawer boxes are now priced at each front's size. 06 is unchanged at $7,720.
- **Not run:** browser suites, `rehearsal`, `review:check`, `check:portal5`. The portal is untouched.

## Implementer run, sprint/furniture-construction (2026-11-29)

Base 41a9eb1; code 92600e2 (CS-611), 196663a (CS-603, CS-604), 46a3a1f (tests, verifier, exports). Targeted suites, plus the rehearsal and portal suites because `quote.ts` changed:

| Command | Result |
|---|---|
| `npm run check:construction` (new) | 56 passed, 0 failed |
| `npm run check:pricing-version` (new) | 41 passed, 0 failed |
| `npm run check:furniture` | 40 passed (its legacy fixture is now a job signed when first opened, per CS-611) |
| `python3 -I docs/development/verify-construction.py review-build/benchmarks` | 31/31 pass (06, 08, 09); 30 fail on the 41a9eb1 outputs |
| `python3 -I docs/development/verify-furniture.py review-build/benchmarks` | 10/10 pass |
| `python3 -I docs/development/verify-benchmarks.py review-build/benchmarks` | Arithmetic 10/10, bottoms 38/38, no collisions. Rough BF (lumber only) is now from the solid manufacturing components: buffet 38.7167 → 19.9119 (its plywood case parts were counted before), bed 91.4931 → 89.5763, dresser 85.38 → 73.5847 |
| Selling estimates against 41a9eb1, 11 fixtures (7 case pieces, 4 beds), new job and signed job | 22/22 identical, field by field; `estimate.json` of 06, 08 and 09 byte-identical; benchmark prices unchanged |
| `test`, `check:phase6` (heading check updated for the general-arrangement and schedule sections), `check:phase5`, `check:phase4` | All passed (54, 76, 93) |
| `check:drawings` 43, `check:design` 72, `check:audit` 100, `check:release` 41, `check:portal5` 46, `rehearsal` | All passed |
| `npx tsc --noEmit -p .` | Clean |

- **Regenerated:** only 06, 08 and 09. The other benchmarks were restored; 07 differed only in the new CSV columns.
- **Not run:** browser suites, `review:check`.
- **Limits:** sizes are shop rules of thumb, stated in the construction module and change report, not an engineering rating. Internal costs leave unpriced fasteners at $0 and say so. Hand changes in the 3D aren't carried into the schedule; the set says so.

## Implementer run, sprint/engineering-verification (work package 6.2, 2026-11-29)

Base 1ee3063; code 23146e5 (CS-616), fb5bbc5 (CS-612, CS-615), 96c61e1 (tests, verifiers).

### Independent verification of the cabinetry benchmarks

`verify-cabinetry.py` (new) reads only the inputs: the shop standards table in each `inputs.md`, and the cabinets and rows in `project.json`. It states its rules in its header and compares them with `components.csv`.

| Check | Result |
|---|---|
| **Coverage** | 44 standard base, wall and tall cabinets in 01–05 and 10, 502 parts. Not covered: the two mantels and one false-front cabinet |
| **What's checked** | Sides; bottom, top and stretchers (cut width = W − 2 × overhang − 2 × nominal + 2 × dado); back (from under the bottom, at toe kick + bottom rail − reveal, to the top); face-frame stiles and rails; row openings |
| **Fronts and boxes** | Inset fronts (opening − 2 × 3/32; pairs floor16((opening − 3 × reveal)/2)); overlay fronts (overlay at the edges, half the mid rail less half the gap); frameless as a face frame of the case edges; drawer boxes (Eagle deductions, floor16, slide length within the clear depth less rear clearance); shelves (inside − clearance; depth − rabbet − setback); stone countertop depth |
| **Result on the 1ee3063 outputs** | One discrepancy: benchmark 02's inset countertop, 25.75 against 25 (CS-616). Everything else matched |
| **Result on the regenerated outputs** | 0 failures |
| **Sensitivity** (planted errors, each caught) | 1/8 inset reveal: 3 failures; wrong Tandem deduction: 9; back rabbet ignored: 29; no dados: 135 |
| **Material requirements** | `verify-benchmarks.py`: arithmetic 10/10, bottoms 38/38, sheet-area bounds pass, no collisions |
| **Shared components** | Countertop runs, depth checked in the verifier; wood tops and toe-kick skins unchanged |
| **Assembly resizing** | `check:engineering` resizes 03's bookcase wall (90 → 96: three 32s; → 100: 33.3125 + 33.375 + 33.3125, exact) and 04's mudroom (102 → 108: 19.0625 + 34.9375 + 34.9375 + 19.0625, cubbies following). The resized cabinets' bottoms, rails, backs and shelves follow their widths (32 base: bottom 31, rail 29, back 31; upper shelf 30.4375). A too-narrow width is refused with the reason |

### Tests

| Command | Result |
|---|---|
| `npm run check:engineering` (new) | 30 passed, 0 failed |
| `check:construction` / `check:furniture` | 56 / 40 passed (drawer-box expectations re-derived by hand for the slide rule) |
| `check:pricing-version` / `check:release` | 41 / 41 passed |
| `test`, `check:phase6` 54, `check:phase5` 76, `check:phase4` 93, `check:drawings` 43, `check:design` 72, `check:audit` 100 | All passed |
| `python3 -I verify-construction.py` / `verify-furniture.py` / `verify-cabinetry.py` | 0 / 0 / 0 failures |
| `npx tsc --noEmit -p .` | Clean, at head and at 23146e5 alone |
| Selling estimates (`estimate.json`) of 02, 06, 09; the benchmark price table | Unchanged |

- **Regenerated:** 02 (countertop and drawings), 06 and 09 (drawer boxes, slides, five-piece hole machining), and 10's `validation.json` and `inputs.md` (one door-swing warning the corrected check finds). The others were restored: their drawings differed only by the date.
- **Not run:** browser suites, `review:check`, `rehearsal`, `check:portal5`. The portal is untouched; `quote.ts` is unchanged in 6.2.

## Implementer run, sprint/cost-reconciliation (work package 6.3, 2026-11-29)

Base 418c2fc; code:
- a38de9b: CS-612 amendment, Tandem 563H/563F;
- 635d6e5: CS-613;
- 5d1ab5f: CS-605;
- c6181ca: CS-607;
- ad27e14: tests and the verifier.

| Check | Result |
|---|---|
| `python3 -I docs/development/verify-costs.py review-build/benchmarks` (new; estimate.json lines and inputs.md rates only) | 10/10 benchmarks. Every category, direct cost = manufacturingCost, gross profit, margin and completeness agree. 06, 08 and 09 incomplete (unpriced plywood), the rest complete |
| Selling estimates of all ten benchmarks against 418c2fc | Identical: price, calculated, manufacturing cost, material cost, hours, every material and hour line, groups |
| `npm run check:costs` (new) | 42 passed, 0 failed |
| `check:engineering` / `check:construction` / `check:furniture` | 35 / 56 / 40 passed (drawer-box expectations re-derived by hand for Tandem 563H) |
| `check:pricing-version` / `check:release` / `check:business` / `check:portal5` / `check:failures` / `check:portal` (type check) | 41 / 41 / 97 / 46 / 22 / clean |
| `test`, `check:phase6` 54, `check:phase5` 76, `check:phase4` 93, `check:drawings` 43, `check:design` 72, `check:audit` 100 | All passed |
| `verify-cabinetry.py` / `verify-construction.py` / `verify-furniture.py` / `verify-benchmarks.py` | 0 / 0 / 0 failures / pass |
| `npm run build:preview`, `npm run review:build` | Built; the README reads branch `sprint/cost-reconciliation` and "not deployed: 28 commits after the deployed artifact version 316" (CS-607) |
| `npx tsc --noEmit -p .` | Clean |

**Regenerated**, all ten benchmarks:
- `estimate.json`: definitions and added fields only; its prices, lines and hours are unchanged;
- `cost-reconciliation.json` and `.md`, and `inputs.md` with the new shop standards;
- for 06, 08 and 09, the furniture outputs and engineering sets (Tandem 563H boxes, incomplete internal cost).

07's furniture CSV and engineering sets were restored, because only their columns and the date differed.

**Not run:** browser suites, `review:check`, `rehearsal`.

**Limits:**
- benchmark overhead is not set (no rate is invented), so profit after overhead equals gross profit and says so; `check:costs` exercises a $20/h rate;
- engineering hours cover joinery, milling and fitting only, so the furniture comparison is labelled not like for like.

## Implementer run, sprint/customer-presentation (work package 6.4, 2026-11-30)

Base 19cbdd8 (the synchronization checkpoint; 74a9e14..19cbdd8 is one documentation commit). Code commits:
- 6339807: CS-610 and CS-622, presentation;
- 50cf387: portal reference;
- a6b9a37: `check:presentation`;
- 6fd8419: drawings and layout;
- fc0ff3c: review renders and packages;
- ec7fc6e: CS-622, the photo render's stamp;
- 52a8588: CS-610, no repeated pictures, side-by-side in the same light, one-design wording.

| Check | Result |
|---|---|
| `npm run check:presentation` (new) | 59 passed, 0 failed: references, current pictures, the stamp per alternative, no picture repeated, side-by-side in the same light, one-design wording, cover, layout, internal design absent, data contract, P5-01/-02/-06/-07/-08 in the output, portal reference and signed design, PDF (footer, page fit, text), offline, phone and desktop |
| `npm run check:browser-present` (built app) | 25 passed |
| `check:phase5` | 76 passed. Fixture picture keys made real (they were placeholders), documented |
| `check:phase6` / `check:portal5` / `check:portal` (type check) | 54 / 46 / clean |
| `test`, `check:phase4` 93, `check:drawings` 43, `check:design` 72, `check:audit` 100, `check:release` 41, `check:pricing-version` 41, `check:business` 97, `check:failures` 22, `check:costs` 42, `check:engineering` 35, `check:construction` 56, `check:furniture` 40, `check:clock` 92 | All passed |
| `verify-cabinetry.py` / `verify-construction.py` / `verify-furniture.py` / `verify-benchmarks.py` / `verify-costs.py` on the regenerated benchmarks | 0 / 0 / 0 failures / pass / 10 checked, 0 failures |
| Selling estimates of all ten benchmarks against the 6.3 delivery (74a9e14) | Identical: every field of `estimate.json` except dates (selling prices 2,860 to 47,390, unchanged) |
| `review:renders` (built app, software WebGL, Quick quality) | Ellery: 3 designs × 2 views × day and evening = 12. Novak: 2 views × 2 = 4 |
| `review:package` | Both presentations made with no picture held back. Ellery prints to 15 Letter pages, Novak to 4, each page after the cover footed with the presentation reference and page. HTML, JSON and PDF text clean (`customerFindings`), no metadata, nothing loaded online (all requests blocked), no internal design |
| `npx tsc --noEmit -p .` | Clean |

**Found and fixed in this run (CS-622):** the first Ellery render set was refused by `review:package`, because every alternative's pictures carried the painted design's key. That was the photo render's stamp bug, fixed in ec7fc6e, and Ellery was rendered again with the fixed build.

**Found and fixed reviewing the rendered fixtures (52a8588):** pictures repeated between the pictures section and the comparisons (Ellery had printed 17 pages); side-by-side rows mixing a design's evening and daytime pictures; "Design A" (the app's tab name) on a one-design job; captions repeating the design's name; a design heading stranded at a page foot.

**Not run:** `review:check`, `rehearsal`, a physical print, and a hardware-GPU render.

**Limits:**
- The renders are Quick quality from software WebGL: representative of the app's output, but not presentation-grade path-traced pictures, and not evidence of real GPU performance.
- The app's "straight on" composition crops the Ellery base cabinets at the bottom. It's kept as the app made it.

## Implementer run, sprint/usability (work package 6.5, 2026-11-30)

- **Base:** f814eb3 (6.4, provisionally accepted, pushed).
- **Commits:**
  - d7eb851: CS-627;
  - e9cd98a: CS-628.
- **Scope:** CSS minimums, labels, keyboard handling and the presentation picture rule. No calculation changed, so the benchmark estimates weren't regenerated; 6.4's evidence stands.

| Check | Result |
|---|---|
| `npm run build:preview && npm run check:usability` (new) | No findings across 39 tab views: 13 tabs at desktop 1440×900, iPad landscape 1180×820 and iPad portrait 820×1180 (touch). Before: 625 small controls, 5 unlabelled fields, 0 sideways scrolling; the room-remove control unreachable by keyboard (not measured by the scan; found in source) |
| `check:presentation` | 62 passed (4 new for CS-628) |
| `check:browser-present` (the built app) | 25 passed. Fixture pictures now carry their design keys |
| `check:phase5` / `check:phase6` / `test` | 76 / 54 / passed |
| `npx tsc --noEmit -p .` | Clean |

**Screenshots:** `docs/development/evidence/6.5/` (iPad portrait with touch emulation; `pointer: coarse` confirmed true).

**Not run:** the other suites (unchanged code), the Python verifiers and benchmark regeneration (no calculation changed), and `review:package`.

**Not verified:** a physical iPad, a screen reader, a physical print.

## Implementer run, sprint/render-quality (work package 6.6a, 2026-11-30)

- **Base:** 1d33f19 (6.5).
- **Changed:** `src/model/renderLook.ts` (composeShot), `src/three/navigation.ts` (composeView), `src/three/Scene.tsx` (furniture group), `src/three/cleanRender.ts` and `photoRender.ts` (yield, context release), `src/ui/DesignRender.tsx` (stopping), `scripts/check-render.ts` (new).

| Check | Result |
|---|---|
| `npm run build:preview && npm run check:render` (new; built app, software WebGL, Quick quality) | 25 passed. Framing: 11 geometry cases, plus the kitchen and pantry in a multi-room job and a furniture job in the app. Stopping: cancel in a batch (earlier picture unchanged, dialog restored, context released), restart, undo mid-render (not kept), single cancel and keep; kept views untouched; no script errors |
| `npx tsc --noEmit -p .` | Clean |

**Screenshots:** `docs/development/evidence/6.6a/`, composed views (live 3D, not renders) of the kitchen, the pantry (another room, with the cut-off warning) and furniture.

**Not run (instructed):** presentation packages, unrelated suites.

**Limits:**
- Software WebGL only. Cancel latency on a real GPU isn't measured.
- The sample pantry, a 72"×60" walk-in, can't be framed whole straight on, and the app says so.
- In a near-square 3D view (a narrow window) a wide run is cut at the sides, and the app says so.

## Implementer run, sprint/component-materials (6.6a closeout f9846f7, be12ff6; 6.6b 0938754; 2026-11-30)

| Check | Result |
|---|---|
| `npm run build:preview && npm run check:render` | 37 passed: framing projected (three.js), save sequence (6), stop-after-current over two pictures, cancel, restart, undo mid-render, single cancel and keep, multi-room and furniture composing |
| `npm run check:components` (new) | 23 passed. With no choices: parts, estimate, checks, movement and construction identical. Mixed table: board feet by species against hand-worked lumps, same total, own and A&M prices, unpriced species marked missing. Cross-grain seat: dimensions with the grain, movement along the length, check. Short-grain leg. Texture rotation. Case piece: walnut fronts, cross-grain veneer sides (no short-grain warning), plywood by area once, walnut lumber, construction schedule |
| `check:furniture` 40, `check:construction` 56, `check:engineering` 35, `check:costs` 42, `check:pricing-version` 41, `check:phase6` 54, `test` | All passed |
| `npx tsc --noEmit -p .` | Clean |

**Not run:**
- **Benchmark regeneration:** no benchmark has component choices, and the no-choice path is shown identical by `check:components`.
- **Other suites:** they cover unchanged code.

**Limits:**
- **Beds:** they keep one species.
- **A table with choices:** priced by A&M's $/BF (or your own and the job's prices), not A&M's lineal-foot board lines.
- **Grain rendering:** the 3D grain turns relative to the texture's default direction.
- **Software WebGL:** the renders ran on software WebGL only.

## Implementer run, 6.6b closeout (3912f0d, 2026-11-30)

| Check | Result |
|---|---|
| `npm run check:components` | 26 passed. Grain only: physical sizes, drawer boxes, hinges, joinery, construction sizes and machining, and the estimate all unchanged; cut sizes with the grain; short grain and cross-grain movement. Species: table lumber from engineering components (stretchers and slats included) against hand-summed board feet and prices; case lumber and plywood from the construction (each component once, 1/4" back, edge banding, missing prices); unchanged drawer-box and hinge lines; customer wording. CS-631: calculation 1 by default, 2 from the construction |
| Outputs without choices against the prior commit 31966b9 (worktree) | Byte-identical: parts, estimates, checks, scope, engineering, construction and quote totals (`evidence/6.6b/baseline-no-choices.md`) |
| `scripts/review/cs631.ts` | CS-631 analysis written (`evidence/6.6b/CS-631-analysis.md`) |
| `check:furniture` 40, `check:construction` 56, `check:engineering` 35, `check:costs` 42, `check:pricing-version` 41, `check:phase6` 54, `test`, `tsc` | All passed or clean |

**Not run:** unrelated suites, rendering (unchanged), benchmark regeneration (the prior-commit comparison covers outputs without choices).

## Implementer run, 6.6b final closeout (6eed2e3, 2026-11-30)

| Check | Result |
|---|---|
| `npm run check:components` | 39 passed. **Both methods (matched sideboard fixtures):** stock of the bottom, sub-top, back, dividers, sides and web frames; the case joint; the parts list's back thickness and notes; parts list and construction in agreement; wording; calculation 2 by method, with alias-priced birch and no plywood for traditional; calculation 1 unchanged by the method. **Older piece:** built as before, flagged, not ready, not migrated on save and reload. **Tables:** calculation 1 by default and unchanged; calculation 2 covers every component, and a metal base's wooden top. Plus the 26 earlier checks (grain invariance, missing prices…) |
| Outputs without choices against 06eb96c (worktree) | Byte-identical except the older solid piece's flag: its checks, construction `notDetailed`, and engineering `ready` |
| `scripts/review/cs631.ts` | CS-631, CS-633 and CS-634 impacts (`evidence/6.6b/CS-631-analysis.md`) |
| `check:construction` 56 (benchmark 09's fixture records traditional), `check:furniture` 40, `check:engineering` 35, `check:costs` 42, `check:pricing-version` 41, `check:phase6` 54, `test`, `tsc` | All passed or clean |

**Not run:** benchmark regeneration (benchmark 09's data gains `solidMethod: traditional`; its outputs are unchanged by construction), unrelated suites.

## Implementer run, 6.6c-A (d5f102e, 2026-11-30)

| Check | Result |
|---|---|
| `npm run check:shop-drawing` | 33 passed. **Fixtures:** fictional 30" bases (a drawer over two doors), one inset face-frame and one frameless overlay. **Front sizes:** worked out independently from the face frame openings and the reveal and gap rules (inset: 26 13/16 × 5 13/16 and 13 5/16 × 19 13/16, with 1/8 pair gaps; frameless: 29 7/8 and 14 7/8 wide, heights filling the case less the gaps), then read back from the printed sheet. **Sheet content:** the overall 30 × 34 1/2, cabinet ID, revision (Original and Rev 2), units, scale, scale bar, and two hinge marks per door. **Notes:** unknowns are named. **Print:** drawing QA passes on tabloid and letter for both shop sets. **No fronts:** the case is drawn and the note says so. |
| `npm test` (check-model) | Passed. The shop set's sheet count is now 4 per cabinet group; the new sheet follows each cabinet drawing. |
| `check:drawings` | 43 passed |
| `tsc` | Clean |
| Sample PDF and PNGs (`evidence/6.6c-A/`) | Printed through `setDocument` on tabloid with headless Chromium; fictional title block |

**Not run:** the broad regression, furniture suites (no furniture code changed), benchmarks, and a physical print.

## Implementer run, 7A (f0b8c65, 2026-11-30)

| Check | Result |
|---|---|
| `npm run check:expense-review` | 20 passed. **Connector:** fictional Purchase records go through the real `expense_transactions` tool (fin.ts) with QuickBooks stubbed; every call is a GET of a single Purchase SELECT, and its guard refuses writes. **Reconciliation:** 12 purchases, $1,856.35, agree; a wrong total, a missing item and a repeated id are each caught; the baseline's JSON is refused. **Queue:** uncategorized, ask-my-accountant and no-account purchases only; item lines count as categorized. **Suggestions:** from the payee's history, with ids; none with no history or a tie. **Duplicates:** flagged both ways, never merged. **Decisions:** never change the purchase. **Re-imports:** nothing doubled; a purchase recategorized in QuickBooks leaves the queue. **Worklist:** the CSV. **Model:** makes no calls. |
| `check:business` | 97 passed |
| `tsc` | Clean |

**Not run:** live QuickBooks (synthetic only, by assignment), a browser pass of the new panel, the broad regression.

## Implementer run, 7A closeout (f1bebf5, 2026-11-30)

| Check | Result |
|---|---|
| `npm run check:expense-review` | 40 passed. **Refused whole, review identical:** total, count, repeated id, Infinity (1e999) and text amounts, 2026-02-30, backwards period, out-of-period row, non-day period, unconfirmed company, another company. **Cap:** warning kept after a JSON round trip. **Changes:** held unless chosen; a chosen change clears the decision, other decisions kept. **Suggestions:** earlier purchases only (a later categorized fuel purchase isn't used); ties give none. **Split:** no suggestion, single-account decision refused. **Storage:** own key, lost update refused and the newer revision loaded, refusing storage shown, unreadable data reported and left alone, delete; nothing in shop.ts. **CSV:** = + - @ neutralized, CR/LF quoted. **Connector:** stubbed, GET only. |
| `npm run build:preview && npm run check:browser-expenses` | 9 passed in Chromium on the built app, fictional fixture: open the file only after confirming the company; queue of 7; reconciled; split asks for line review; tampered file refused with its reason and the queue unchanged; confirmation cleared per file; reload keeps the review and decision; no request carried any of it; delete clears the screen and storage. Screenshot `evidence/7A/expense-review-smoke.png`. |
| `check:business` 97, `tsc` | Passed, clean |

**Not run:** real books (by assignment), the broad regression.

## Implementer run, CS-623 to CS-626 (56d8123, 2026-12-01)

| Check | Result |
|---|---|
| `npm run check:job-costing` | 23 passed on synthetic jobs. **CS-626:** default null; no profit after overhead or margin; 0 is a rate; a rate set is subtracted; the export says so. **CS-623:** the clean final case; an open order, owed bills (now committed), unconfirmed hours and a running clock each block; warnings stay listed without blocking. **CS-624:** current baseline said; frozen kept against a later design change, with the drift equal to the price difference; refreezing doesn't move it. **CS-625:** categories by id add up to the direct cost; categorized and unassigned spend; categories survive saving; an older frozen estimate reads as null; the export schema. **Prices:** the selling price equals the quote engine's. |
| `check:costs` | 43 (one check updated: overhead "not set" is now null, 0 is a rate; one added) |
| `check:phase4` 93, `npm test`, `check:business` 97, `check:construction` 56, `check:pricing-version` 41, `tsc` | Passed, clean |
| `git diff 166fb0f -- src` | No change to the quote engine or price book |

**Not run:** the broad regression, and a browser pass of the costs panel.

## CS-654 desktop workspace audit (sprint/ui-workspace, base 82f92c4, 2026-12-09)

Audit evidence only; no application code changed, so no regression suite was run.

| Check | Result |
|---|---|
| All 13 workspaces captured at 1440×900 and 1280×800 (Vite dev build, sample kitchen, Chromium with software WebGL) | 26 screenshots; 0 page errors. A selection in `ui-workspace/current/` |
| Element bounds in the page (Design, 1280×800) | Header 135 px; viewport 628×665; view tools 77 px and add toolbar 105 px over the viewport; view tools start at x = 247, over the left sidebar |
| Workspace switch and selection timing (dev build, software GL; indicative only) | Switch 4–82 ms, Quote 343 ms; selecting a cabinet 260–505 ms; a no-op edit 472 ms. To be re-measured in the production build (W8) |
| Mockup states rendered (`mockups/workspace.html`) | Viewport 668×690 at 1280×800 with nothing over it; 1232×690 in focus mode; 828×790 at 1440×900; no sideways scroll |
| `mobile/m3d10-app-sync` at f80ce47 reviewed read-only | No desktop `src/` changes; integration points recorded in UI-AUDIT.md. Not merged |

### CS-654 W0 (action registry, workspace preferences, layout check)

| Check | Command | Result |
|---|---|---|
| Preferences and action list | `npm run check:workspace` | 38 passed, 0 failed |
| Model | `npm test` | all model checks passed |
| Design | `npm run check:design` | 72 passed |
| Browser design | `npm run build:preview && npm run check:browser-design` | First run on W0: 1 of 15 failed (only the summary line was kept, so which check is not known). Rerun on the same build: 15/15. Pre-W0 build (39f3fed): 15/15. Recorded as one unexplained failure that didn't repeat |
| Layout baseline and inventory | `npm run check:layout -- --write` (W0 build) | 5 sizes × 13 workspaces; inventory 34 places, 1,838 entries, 1,014 distinct controls; Design at 1280×800: header 135 px, view 628×665, 38% covered |
| No visual change from W0 | `npm run check:layout` on the pre-W0 build (39f3fed) against the W0 baseline | 68 passed, 0 failed; identical inventory counts and layout figures |

### CS-654 W1 (application shell: rail, one-row top bar, stage tabs, File menu, Settings)

| Check | Command | Result |
|---|---|---|
| Preferences and action list | `npm run check:workspace` | 38 passed, 0 failed (two assertions updated: Go to Estimate, 14 destinations) |
| Shell workflows (new) | `npm run build:preview && npm run check:shell` | 25 passed, 0 failed, three runs in a row: rail to entry stage, stage tabs, last stage remembered per workspace, Settings, File menu (arrow keys, Escape, outside click), Project file and New job dialogs close on Escape and block shortcuts while open, ⌘K open/close and "quote" finds Estimate, typing and Backspace stay in a field, no sideways scroll at 1024/1280/1440 |
| Usability sweep | `npm run check:usability` | 0 findings across 42 views (14 workspaces × desktop, iPad landscape, iPad portrait); 31 before the W1 fixes |
| Layout and inventory | `npm run check:layout` against the W0 baseline (with `ui-workspace/inventory-map.json`) | 68 passed, 0 failed on the final W1 build: every inventoried control shown or mapped; no screen at any of the five sizes has more controls past the edge or under something; Design at 1280×800 header 135 → 44 px, 3D view 628×665 → 580×716, covered 38% → 34% |
| Browser design | `npm run check:browser-design` | 15/15 (the intermittent W0 failure did not recur) |
| Saves | `npm run check:browser` | 16/16 |
| Bank rules | `npm run check:browser-bankrules` | 8/8 |
| No-WebGL | `npm run check:browser-2d` | 15/15 |
| Rehearsal | `npm run rehearsal` | passed |
| Model, design, types | `npm test`; `npm run check:design`; `npx tsc --noEmit -p .` | passed; 72; clean |
| Customer Present screen | File ▸ Present at 1280×800 (`ui-workspace/w1/1280-Present-customer.png`) | no rail, top bar, save status or business navigation shown |
| Known pre-existing failure | `npm run check:browser-expenses` | times out waiting for the expense table; fails identically on the pre-W1 build, so not caused by W1. Open |

### CS-654 W2–W3 (design toolbar, Add palette, status bar; resizable, foldable panels and focus mode)

Built app (`npm run build:preview`), Playwright headless shell, software WebGL. Run in this container; no real MacBook, trackpad, GPU or iPad touch.

**Unobstructed Design view** (`check:layout`; the 3D view's area not covered by any control, measured in the page, at each size):

| Size | W0 baseline | W2 | W3 (automatic panels) |
|---|---|---|---|
| MacBook 1280×800 | 628×665, 38% covered, 258,924 px² | 580×689, 2%, 391,628 px² | 700×690, 1%, 478,170 px² (47% of the window) |
| MacBook 1440×900 | 409,918 px² | 740×789, 1%, 578,021 px² | 828×790, 1%, 647,579 px² (50%) |
| MacBook Pro 14 1512×982 | 524,462 px² | 812×871, 1%, 700,179 px² | 900×872, 1%, 776,952 px² (52%) |
| iPad landscape 1180×820 | 224,242 px² | 480×709, 2%, 333,514 px² | 832×710, 1%, 584,813 px² (60%) |
| iPad portrait 820×1180 | 450,180 px² | 772×732, 1%, 559,453 px² | 772×732, 1%, 559,453 px² (58%) |

Focus mode at 1280×800: the view is 1232 px wide (`check:shell`), with the tool row and status bar kept.

| Check | Command | Result |
|---|---|---|
| Preferences, keys, panel fitting | `npm run check:workspace` | 57 passed, 0 failed (W2 48; W3 adds fitPanels at many widths, give-way order, [ ] F keys, F ignored in fields, Esc leaves focus only when nothing is picked) |
| Shell and Design workflows | `npm run build:preview && npm run check:shell` | 68 passed, 0 failed: Add palette (A, search, Enter, recent, categories), Camera/Show/Capture menus, view keys 1–6, frame and reset change nothing in the project, issues list selects and frames, status-bar estimate equals Estimate's total and the Settings toggle hides it, Present shows no status bar, estimate or rail, a dialog opened from a popover outlives it; automatic widths at 1512/1440/1280/1180/1024, [ ] fold and persist through reload, divider drag kept after reload, right panel can't crush the view, double-click resets, arrow keys resize without touching the design, F focus, Esc order, keys typed in a field ignored, 1024×700 with the widest panels keeps a 420 px view with no sideways scroll, Reset layout |
| Layout and inventory | `npm run check:layout` (on a snapshot of the build) | 73 passed, 0 failed on the final W3 build: every inventoried control shown or mapped (the W2 moves are in `inventory-map.json`); no screen at any size has more controls past the edge or under something; the unobstructed view larger at every size (table above). On the W2 build it was 71/2: 15+ moved controls not yet mapped, and the 3D view at 1280 narrower than W0 (580 vs 628 px), which W3's automatic widths fixed. A first W3 snapshot, taken before the two wrap fixes, also failed 71/2: one control past the edge in Design at 1280 and at 1180 |
| Usability sweep | `npm run check:usability` | 0 findings across 42 views on the final build (6 "small" status-bar buttons found at W2, raised to 24 px) |
| Browser design | `npm run check:browser-design` | 15/15 (selectors moved to the toolbar; run before the final two CSS wrap fixes) |
| No-WebGL | `npm run check:browser-2d` | 15/15 (elevation through the Elevation menu) |
| Saves | `npm run check:browser` | 16/16 |
| Customer presentation | `npm run check:browser-present` | 25/25 |
| Photo render | `npm run check:render` | 37/37, run alone. Two test changes, both in the harness: seeding once per page (below), and the undo-mid-render case. That case sent Ctrl+Z while the Photo render dialog was open; since W1 an open dialog owns the keyboard, so the key correctly no longer reaches the design. It now checks that the design is unchanged and the picture kept. A design that changes while a picture is stored is still refused: the save-sequence checks in the same suite cover it |
| Bank rules; rehearsal | `npm run check:browser-bankrules`; `npm run rehearsal` | 8/8; passed (rehearsal's view loop moved to the tool row and Elevation menu). Both timed out when run alongside other browser suites; run alone, they pass |
| Expense review (CS-655) | `npm run check:browser-expenses` | 9/9, twice on the W3 build; it had failed on the pre-W1 and W1 builds. Tracked as CS-655 |
| Model, design, drawings, costs, presentation, types | `npm test`; `check:design`; `check:drawings`; `check:costs`; `check:presentation`; `npx tsc --noEmit -p .` | passed; 72; 45; 43; 62; clean |
| Screenshots | `npm run check:shell -- docs/development/ui-workspace/w3` | `ui-workspace/w3/`: Design at 1280 and 1440, Add palette, issues, focus at 1280 and 1440, File menu, Present (customer screen: no rail, status bar or estimate) |

**Harness fix found in this gate.** `check:render` "Stop after this one, two views" failed on W2 and W3 (twice) and passed on W1, with the render, store and save code byte-identical. The cause: the tests seeded storage on load unless a sessionStorage marker was present, and after a render on file:// the marker did not survive the test's reload. The harness re-seeded the original one-view project over the test's injected second view. `check:shell` hit the same on its panel-persistence reload. Both now seed once per page through `window.name`. The app's code is unchanged by this fix.

### CS-654 W4 (one docked contextual inspector; floating Editor retired)

Built app (`npm run build:preview`), Playwright headless shell, software WebGL; `check:inspector` uses the app's 2D mode (`?graphics=2d`), since the fields don't depend on the 3D view. Run in this container; no real MacBook, trackpad, GPU or iPad touch. Browser suites were run one at a time.

| Check | Command | Result |
|---|---|---|
| **Field parity (before retiring the Editor)** | `npm run check:inspector` (record: `-- --write` on the pre-W4 build) | **145 passed, 0 failed.** The record (`ui-workspace/editor-fields.json`) has 50 Add-palette items: every catalog cabinet (Base, Wall, Tall, Corners, Mudroom, Library & pilasters, Fireplaces & mantels, Closets) and every room item (Island, Pilaster, Mantel, Floating shelf, Fridge surround, Beadboard (wall panel), Door or window, Coffered ceiling, Rolling ladder, Lighting, Sections). For each one, every Editor field and button is in the docked inspector with all sections open, and each Editor tab is a section heading. Wall finishes › Beadboard backsplash had no Editor, so it has no record. **Negative control:** with the proposal section's drawing buttons removed, the check failed and named the four missing buttons; restored. `Editor.tsx` was deleted only after this passed |
| Inspector workflows | `npm run check:shell -- docs/development/ui-workspace/w4` | 85 passed, 0 failed (68 at W3; W4 adds 17): nothing picked shows Whole job and In this room; a base cabinet opens at Size & placement and Openings, with one name box and one actions row and no floating editor; Enter and Space fold a heading with focus kept; folding persists through reload; one length edit is one undo step, and redo restores it; Next cabinet keeps the same sections; Open all / Close all; no element id used twice with every section open; Add › Coffered ceiling and Rolling ladder show here, and Esc returns to the room; several picked shows the group panel in folding sections; adding in focus mode brings the inspector back at Size & placement |
| Preferences, keys, edit/reveal | `npm run check:workspace` | 64 passed, 0 failed: edit(cabinet) picks it and reveals Size; a tab reveal; a room element is held, and Esc puts it away; picking clears it |
| Layout and inventory | `npm run check:layout` (on a snapshot of the build) | 73 passed, 0 failed (on the build before the final button-wrap CSS, which only narrows buttons). The unobstructed Design view is unchanged from W3 at every size. The add loop now records the docked inspector with every section open; the Editor's tabs, chrome and id-named controls are mapped in `inventory-map.json` (see CS-657). The first run failed 72/1 on those 48 unmapped names, every field one of which is in the parity record |
| Usability sweep | `npm run check:usability` | 0 findings across 42 views (final build, after the button-wrap fix) |
| Browser design | `npm run check:browser-design` | 15/15 after a selector fix: two checks found their section by `h3:text(...)`, and in a folding section the title is a button inside the h3. Arrange is now found by `section.isec` and "Check the drawings" by `section.sec > header > h3` |
| No-WebGL; saves; presentation | `check:browser-2d`; `check:browser`; `check:browser-present` | 15/15; 16/16; 25/25 |
| Photo render | `npm run check:render` | 37/37 on the final runs; **intermittent**: two of five runs on the W4 build failed in "Stop after this one, two views" (the second view injected into storage before a reload was not there). The same test passed on the W3 build. CS-658 |
| Bank rules | `npm run check:browser-bankrules` | 8/8 on W4; **intermittent**: it failed twice on W4 and twice on the accepted W3 build in the same hour (after a reload the saved rules were not in storage), and passed on W4 while failing on W3 a minute later. Not caused by W4. CS-658 |
| Rehearsal; expense review | `npm run rehearsal`; `check:browser-expenses` | passed; 9/9 |
| Model, design, drawings, costs, presentation, failures, bench, types | `npm test`; `check:design`; `check:drawings`; `check:costs`; `check:presentation`; `check:failures`; `npm run bench`; `npx tsc --noEmit -p .` | passed; 72; 45; 43; 62; 22; ran (CSV outputs not committed); clean |
| Engineering and pricing | `npm run review:benchmarks`, then `python3 -I docs/development/verify-{cabinetry,construction,furniture,benchmarks,costs}.py review-build/benchmarks` | 0 / 0 / 0 failures / bottoms 38, 0 / 10 checked, 0 failures. W4 changes no model, pricing or drawing code |
| Screenshots, checked by eye | as above | `ui-workspace/w4/`: `1440-Inspector-room` (nothing picked), `-cabinet` (a new pilaster: Issues, then Size & placement revealed below the sticky name), `-ceiling` (a room element with "‹ Room"), `-group` (14 picked: Finish, Move together, Sizes, Arrange). Two defects found by eye and fixed: a revealed section scrolled under the sticky header (scroll margin), and long action buttons ran past the panel edge (they wrap now). The other images are the W2–W3 states on the W4 build |

**Defects found and fixed in W4:** CS-656 (one length edit took two undo steps, pre-existing); CS-657 (duplicate ids while the Editor was open, removed with it).

### CS-654 W5 (project outline, component library, context menu; hardened field parity)

Built app (`npm run build:preview`), Playwright headless shell, software WebGL (SwiftShader), in this container; no real MacBook, trackpad, GPU or iPad touch. Browser suites were run one at a time. Figures are from the final build unless noted.

| Check | Command | Result |
|---|---|---|
| **Field parity, hardened** | `npm run check:inspector` | **197 passed, 0 failed.** The W4 record (`ui-workspace/editor-fields.json`) is now pinned by its SHA-256, so it can't be rewritten silently (`--write` only writes `editor-fields.new.json`). The check runs the **recorded** items, not whatever the Add palette shows today, and fails if a recorded item is missing from the palette or a palette item has no record. 12 representative edits (base width, wall height, pantry depth, lazy susan return, pilaster capital, mantel frieze, floating shelf solid face, door width, coffers across, ladder rail height, beadboard height, lighting cans) each change exactly one item and nothing else in the project (room, settings, quote, finishes and name unchanged), Undo restores it exactly and the box shows the old value, and Redo re-applies it. **Negative control:** with Tall › Tall pantry filtered out of the Add palette, `ONLY=Tall` failed 12/2 naming it ("every recorded item is still in the Add palette: Tall › Tall pantry" and its representative edit); reverted and rebuilt before the full run |
| Outline, library, context menu | `npm run check:shell -- docs/development/ui-workspace/w5` | **114 passed, 0 failed** (85 at W4; W5 adds 29): Outline › Library › Shop standards tabs; the outline lists the room, walls, cabinets and components; a row click picks the cabinet (inspector and row marked); a pick elsewhere marks its row and keeps it in sight; Shift-click adds; a shut wall stays shut through a reload; arrows, End, Home, ArrowRight, Enter in the tree; search keeps the rows above a match, Enter picks the first, Esc clears; the room's issue badge equals the status bar's count; the eye hides and Show hidden restores; right-click lists the registry's actions with their keys, arrows move through it, Esc closes it keeping the pick, Duplicate adds one (undo removes it), Hide in view hides; Library search, Adds to › Left wall puts the cabinet there and is remembered, Save to My cabinets adds a named entry that adds like any other; the chosen left tab survives a reload. Large job: 300 cabinets give 309 rows; a deep row picked in 977 ms to the inspector (software WebGL), search narrows in 7 ms. One earlier run failed the W3 check "folded panels stay folded after a reload" (CS-658); the runs before and after passed |
| Outline model, preferences | `npm run check:workspace` | 81 passed, 0 failed (64 at W4): every key valid and unique; every cabinet once; wall order; one room at the top; components; `pathTo`; search (every word, rows above kept); a fictional job with two properties, two floors and a reference scan groups by property, then floor only where floors differ, inactive rooms one row each, the scan under its room marked "reference only"; 600 cabinets built and searched in 1.3 ms; the new preferences (left tab, open rows, Adds to) kept, and unknown values fall back; context-menu actions come from the registry |
| Layout and inventory | `npm run check:layout` (on a snapshot of the build) | **73 passed, 0 failed** on the final build. Every one of the 1,062 recorded names is still shown or mapped. Folding sections on screen (the room settings under the empty inspector, the Library's groups) are opened before recording. The first run (one build earlier) failed 72/1 on exactly the three names W5 retired: the Cabinets and Room tabs and the old Add to select. They are now mapped to the Library tab, the empty inspector and Library › Adds to. The unobstructed Design view is unchanged from W4 at every size (for example 700×690 at 1280×800, 1% covered) |
| Usability sweep | `npm run check:usability` | 0 findings across 42 views on the final build. The first run found 4 controls under 24 px: the outline's fold arrows (18×22); now 24×24 |
| Browser design | `npm run check:browser-design` | 15/15 on the final build. The run before failed one reload-after-storage check ("a cover note too long … is caught as cut off"), the CS-658 pattern; it passed on the rerun |
| No-WebGL; saves; presentation; render; bank rules; rehearsal; expenses | `check:browser-2d`; `check:browser`; `check:browser-present`; `check:render`; `check:browser-bankrules`; `rehearsal`; `check:browser-expenses` | 15/15; 16/16; 25/25; 37/37; 8/8; passed (every Library item added along all four walls, after a click on the Library tab); 9/9. All on the build just before the final fold-arrow size change (CSS only) |
| Model, design, drawings, costs, presentation, failures, bench, types | `npm test`; `check:design`; `check:drawings`; `check:costs`; `check:presentation`; `check:failures`; `npm run bench`; `npx tsc --noEmit -p .` | passed; 72; 45; 43; 62; 22; ran (CSV outputs not committed); clean |
| Engineering and pricing | `npm run review:benchmarks`, then `python3 -I docs/development/verify-{cabinetry,construction,furniture,benchmarks,costs}.py review-build/benchmarks` | 0 / 0 / 0 failures / bottoms 38, 0 / 10 checked, 0 failures. W5 changes no model, pricing, drawing or file-format code |
| Screenshots, checked by eye | as above | `ui-workspace/w5/`: `1440-Outline` (B2 picked from its row), `-Outline-picked` (the next cabinet picked from the inspector, its row marked), `-Context-menu` (right-click on a row: actions, keys, Delete in red), `-Library` (Adds to, My cabinets with a saved entry, compact groups), `-Inspector-room` (nothing picked: Whole job, In this room, then the old Room tab's sections folded). Found by eye and fixed: the room badge counted an issue between two cabinets twice (4 against the status bar's 3; groups now count each once), and the "Adds to" text was cut off at 248 px (shortened). The other images are the W2–W4 states on the W5 build |

**Large-job timing (300 cabinets, in this container).** The outline's own work is small: in the 2D view a deep row is picked in 150–220 ms and search narrows in 38 ms (Playwright timings). In 3D with software WebGL, a pick took 2,133 ms to reach the inspector because every pick re-rendered all 300 cabinet components, each resolving its ends against all the others. `CabinetModel` is now memoized, so a pick re-renders only the cabinets whose highlight changed: 2,133 → 965–1,037 ms. What remains is SwiftShader drawing 300 cabinets (several seconds per frame for Playwright's own actions, 8 s for a plain scroll), which a GPU does not have; W8 should profile on real hardware.


### CS-654 W6 (remaining workspaces: Shop › Orders, Drawings, Business, Furniture, Clients)

Built app (`npm run build:preview`), Playwright headless shell, software WebGL, in this container; no real MacBook, trackpad, GPU or iPad touch. Browser suites were run one at a time. Code: `9769df2`.

| Check | Command | Result |
|---|---|---|
| Workspaces | `npm run check:shell -- docs/development/ui-workspace/w6` | **123 passed, 0 failed** (114 at W5; W6 adds 9). Design's right panel has no tabs. Whole job › Orders for this job opens Shop › Orders (release, door and drawer orders, the drawer box calculator opens). Whole job › Cut list for this job opens Shop › Cut lists. The Drawings toolbar is one row at 1280 with Add dimension and the zoom figure whole. Business navigation marks the current view and is left-aligned. No furniture caption spills out of its card. Clients lists a job's stages with no client open. 300-cabinet timing: 309 rows, pick 1,048 ms, search 6 ms. The first run did not start: two checks declared the same variable (`bar`), fixed in the script |
| Usability sweep | `npm run check:usability` | **0 findings across 45 views** (15 screens × 3 sizes, Orders added). The first run found 15 per size, all on Orders: the release's site-measurement inputs had only a "—" placeholder for a name. They were in a panel tab the sweep never opened. Each is now named "<measure>, measured on site" |
| Layout and inventory | `npm run check:layout` (on a snapshot of the build) | 72 passed, 1 failed: the three names W6 retired or renamed (`tab:Cabinet`, `tab:Cut list`, the site-measurement input's old "—" name), now mapped in `inventory-map.json`. The rerun with the map is recorded under W7, whose build also contains W6. The unobstructed Design view is unchanged (700×690 at 1280×800, 1% covered) |
| Browser design; no-WebGL; presentation; field parity | `check:browser-design`; `check:browser-2d`; `check:browser-present`; `check:inspector` | 15/15 on the final build (the build before had failed one reload-after-storage check, "a cover note too long … is caught as cut off": CS-658, taken up in W8); 15/15; 25/25; 197/0 |
| Model, design, drawings, costs, presentation, failures, workspace, types | `npm test`; `check:design`; `check:drawings`; `check:costs`; `check:presentation`; `check:failures`; `check:workspace`; `npx tsc --noEmit -p .` | passed; 72; 45; 43/0; 62; 22; 81/0; clean. W6 changes no model, pricing, drawing or file-format code; the order components are the same ones, moved |
| Screenshots, checked by eye | as above | `ui-workspace/w6/`: `1280-Shop-Orders` (release first, then doors), `1280-Drawings` (one-row toolbar, 37% whole), `1280-Business` (side list, current view marked), `1280-Furniture` (captions wrap). The other images are the W2–W5 states on the W6 build |

### CS-654 W7 (interface consistency: keys, tooltips, terms, icons, Present lock)

Same setup as W6. Code: `64990ec`. Browser suites run one at a time on the W7 build, which contains W6.

| Check | Command | Result |
|---|---|---|
| Shell, keys and the Present lock | `npm run check:shell -- docs/development/ui-workspace/w7` | **131 passed, 0 failed** (123 at W6; W7 adds 8): header Undo's tooltip spells the key for this device (Ctrl+Z in this Linux browser); the panel toggles name what the panels hold now; `?` opens the shortcut sheet and Escape closes it; ⌘K shows each action's key; the File menu lists Keyboard shortcuts; while presenting, Delete, Backspace, ⌘Z, ⌘K, `?`, A and H open nothing and leave the design unchanged (11 → 11 cabinets). Two earlier runs failed on the new checks themselves: one crashed reading a project that an earlier check had replaced, and one found 0 cabinets to protect. The check now loads the sample kitchen first. The folded-panels reload check now waits for the write to be committed (W8 helper, `scripts/persist.ts`) |
| Registry, terms, glyphs | `npm run check:workspace` | 88 passed, 0 failed at `64990ec` (81 at W6): label and hint form, keys only where keys run, Ctrl spelling off a Mac, every key on the sheet, `?` not while typing, no old screen names in on-screen text, no stray glyphs |
| Layout and inventory | `npm run check:layout` (snapshot) | 72 passed, 1 failed: `button:Rendering tab`, renamed "Go to Present" by W7, now mapped. W6's three mapped names pass. View unchanged (700×690 at 1280×800) |
| Usability; presentation; no-WebGL; design; render; rehearsal | `check:usability`; `check:browser-present`; `check:browser-2d`; `check:browser-design`; `check:render`; `rehearsal` | 0 findings (45 views); 25/25; 15/15; 15/15; 37/37 (it waits for the renamed "saved in Present" message); passed |
| Model, design, drawings, costs, presentation, failures, types | `npm test`; `check:design`; `check:drawings`; `check:costs`; `check:presentation`; `check:failures`; `npx tsc --noEmit -p .` | passed; 72; 45; 43/0; 62; 22; clean. W7 changes only wording in model files (where to enter a price), no figures |
| Screenshots, checked by eye | as above | `ui-workspace/w7/1280-Shortcuts`: grouped keys spelled for this device. Found by eye: "⇧-click" read "Shift+-click" off a Mac, and the move row put ⇧ in its sentence. Fixed after this run (`Shift+click`; "1" with Shift held"), with a check added, and verified in the W8 build |

### CS-654 W8 (performance, persistence testing, hierarchy identity)

Code: `0585be5` (the shell suite's move to http is in the verification commit). Browser suites run one at a time on the W8 build (`npm run build:preview`), which contains W6 and W7. Timings are from this headless container, not from hardware: they compare before and after, they are not a user's figures.

| Check | Command | Result |
|---|---|---|
| Responsiveness, measured | `npm run check:performance -- docs/development/ui-workspace/w8/performance-after.csv` (before: the same at `28a4647` → `performance-before.csv`) | **5 passed, 0 failed** (4/5 before: the 300-cabinet estimate missed its 1 s budget at 2188 ms). 300 cabinets, before → after: pick 85 → 33 ms; width edit painted 314 → 93 ms; edit to estimate 2188 → 605 ms; keystroke 278 → 83 ms; open the Estimate 30,345 → 3,500 ms; open Drawings 2,034 → 1,421 ms. Sample kitchen unchanged or faster (edit 12 ms, estimate 372 ms) |
| Persistence | `ROUNDS=20 npm run check:persistence` | **9 passed, 0 failed**: 20 of 20 edits kept through a reload, each read back from a second page within 31 ms; panel state 20 of 20; seeding without racing the autosave; "Changed in another window"; "Not kept on this device" on a full device; no page errors |
| Converted storage checks (CS-655, CS-658) | `check:browser-expenses`; `check:browser-bankrules`; `check:browser-design`; `check:browser` | 9/9; 9/9 (adds "the rule reached this browser's storage before the reload"); 15/15; 16/16 |
| Shell | `npm run check:shell -- docs/development/ui-workspace/w8` | **131 passed, 0 failed, three runs in a row**, served over http. Before the move, on `file://`, the same build failed "folded panels stay folded after a reload" in 2 of 3 runs (the write never reached a second page within 5 s), and the third run passed 131/0: the CS-658 harness pattern. Screenshots `ui-workspace/w8/`. By eye: the shortcut sheet reads "Shift+click" and "1" with Shift held" (the W7 finding is fixed) |
| Same figures | `npm test`; `check:costs`; `check:design`; `check:drawings`; `check:failures`; `check:construction`; `check:engineering`; `check:furniture`; `check:release`; `check:job-costing`; `check:pricing-version`; `check:components`; `check:shop-drawing`; `check:phase4`; `check:phase5`; `check:phase6`; `check:business`; `check:audit`; `check:expense-review`; `check:bookkeeping`; `check:clock`; `check:presentation` | all passed: 43/0, 72, 45, 22, 56/0, 35/0, 40/0, 41/0, 30, 41/0, 39, 33, 93, 76, 54, 97, 100, 40, 193, 92, 62 |
| Benchmarks | `npm run review:benchmarks` then `python3 -I docs/development/verify-{cabinetry,construction,furniture,benchmarks,costs}.py review-build/benchmarks` | 0 failures in each; 38 bottom totals; 10 cost benchmarks |
| Caches and identity | `npm run check:workspace` | **97 passed, 0 failed** (88 at W7): cached sheet layouts equal an uncached run; a changed job is re-packed; kept layouts are read-only; layout issues repeat exactly; same-named floors stay two groups; a rename keeps row keys; 11 look-alike or long IDs give 11 keys; IDs that already fit are their own keys; keys are stable; `Shift+click` on the sheet |
| Types | `npx tsc --noEmit -p .` | clean |

### CS-654 consolidated regression gate (W1–W8 desktop release candidate)

Build: `npm run build:preview` from `0585be5` (no application code changed after it; later commits change only checks and docs). Browser suites run one at a time. Synthetic data only; headless Chromium in a Linux container, not the owner's hardware.

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit -p .`; `npm run check:portal` | clean; clean |
| Model and figures | `npm test`; `check:workspace`; `check:costs`; `check:design`; `check:drawings`; `check:failures`; `check:construction`; `check:engineering`; `check:furniture`; `check:release`; `check:job-costing`; `check:pricing-version`; `check:components`; `check:shop-drawing`; `check:phase4`; `check:phase5`; `check:phase6` | passed; 97/0; 43/0; 72; 45; 22; 56/0; 35/0; 40/0; 41/0; 30; 41/0; 39; 33; 93; 76; 54 |
| Business and books | `check:business`; `check:audit`; `check:expense-review`; `check:bookkeeping`; `check:clock`; `check:presentation` | 97; 100; 40; 193; 92; 62 |
| Benchmarks | `npm run review:benchmarks`; `python3 -I docs/development/verify-{cabinetry,construction,furniture,benchmarks,costs}.py review-build/benchmarks` | 0 failures in each; 38 bottom totals; 10 cost benchmarks |
| Shell and layout | `check:shell` (×3); `check:layout` (snapshot) | 131/0 three times; **73 passed, 0 failed** (all W6–W7 names mapped; view 700×690 at 1280×800, 1% covered) |
| Inspector, usability | `check:inspector`; `check:usability` | 197/0; 0 findings (45 views) |
| Design, present, no-WebGL, render, rehearsal | `check:browser-design`; `check:browser-present`; `check:browser-2d`; `check:render`; `rehearsal` | 15/15; 25/25; 15/15; **37/37** after conversion (see below); passed |
| Saves and storage | `check:browser`; `check:persistence`; `check:browser-expenses`; `check:browser-bankrules` | 16/16; 9/9; 9/9; 9/9 |
| Clock, kiosk, portal, packet | `check:browser-clock`; `check:kiosk`; `check:portal5`; `check:consultation-packet` | 13/13; 18/18; 46/46; 6/6 |
| Speed | `check:performance` (W8); `bench` | 5/0; ran (sample kitchen quote 8.5 ms, 55-cabinet stress 22.1 ms) |

**One failure in the gate, a harness defect, fixed and rerun.** `check:render` crashed on its first gate run at "Stop after this one, two views": the check wrote a second view into storage and reloaded at once on `file://`, and the app came back without it, so "every kept view" was disabled (the CS-658 pattern, listed in W8 as not yet converted). The check now runs over http and waits for the write to be committed before reloading (`8b036c8`); rerun **37 passed, 0 failed**. After the runs, `docs/development/evidence` was restored and the root CSVs written by `bench` were removed.

## CS-659 W9 stages 1–3: exchange port, identity binding, consultation review (sprint/ui-workspace, 2026-12-11)

Baseline: the accepted desktop release candidate 3dd352a is preserved as branch `baseline/cs-654-desktop-rc1` (pushed) and tag `cs-654-desktop-rc1` (local only: the proxy refused the tag push with HTTP 403; not retried). Codex's modules are vendored from `31594d1` with SHA-256 provenance. All data is synthetic (fictional project CSX-DEMO-912, `example.invalid`), made by Codex's own `workspace.mjs` (`node scripts/exchange/make-workspace.mjs <dir>`).

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit -p .` | clean |
| Exchange port and binding (Node, the same browser shims) | `npm run check:exchange` | 36 passed, 0 failed: vendored files match `31594d1`; SHA-256 parity; catalog, issued order, approved returns and review of 5 returns identical to Codex's Node run; approve refused read-only with the archive unchanged; broken, damaged and foreign folders refused; binding by ID only, round trip through the file, pricing unchanged, rename/move/retire/orphan reported |
| Consultation review in the built app | `npm run build:preview`; `npm run check:browser-exchange` | 25 passed, 0 failed: off by default (no section, no ⌘K command, Settings toggle unchecked); on, the synthetic folder opens, 3 room rows, 2 issued revisions with one current, approved returns and the preview shown as separate states, nothing bound by opening, Bind stores the registry tuple verbatim, visit-2 previews "not approved yet", no approve control, a foreign return refused, the outline room menu opens Clients with the review open and the room picked out; no page errors |
| Regression (targeted) | `npm test`; `check:workspace`; `check:costs`; `check:design`; `check:presentation` | passed; 97/0; 43/0; 72; 62 |
| Shell | `check:shell` | 131/0 (708 s in this container; an earlier run cut off by a 600 s `timeout` I set was a harness limit, not a failure) |
| Usability and layout | `check:usability`; `check:layout` | 0 findings (45 views); 73/0 (the consultation section is off by default and adds nothing to the baseline) |

Not claimed: anything about Cabinet Studio Exchange on the Mac, real iPad returns, device sync or hardware; the browser runs Codex's catalog and review only, read-only. Each browser suite ran alone against `dist-preview`.

## CS-659 W9 review fixes and stages 4–5: reference scans and site measurements (sprint/ui-workspace, 2026-12-11)

Review fixes after 5aa9dac committed at `0cff284`; stages 4–5 at `033bf87`. Baseline branch `baseline/cs-654-desktop-rc1` re-checked at 3dd352a (`git ls-remote`). Codex's scan-to-design modules vendored from `31594d1` with SHA-256 provenance. All data is synthetic: the "Scanned exchange" fixture is built by Codex's own `workspace.mjs`, `roomplan` and `field-review` code (`node scripts/exchange/make-workspace.mjs <dir>`), with a fictional project and observer.

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit -p .` | clean |
| Review fixes (Node, the browser shims) | `npm run check:exchange` at 0cff284 | 60 passed, 0 failed: one-room binding mints unique, stable `room_` IDs (on and off screen; a legacy `room-1` binding reported); authority and project refused across binding, name refresh, checking, opening and preview; 14 malformed registries and the port's no-project, conflicting, foreign-authority, unreadable and smuggled-return cases fail closed |
| Stages 4–5 (Node, the browser shims) | `npm run check:exchange` | 87 passed, 0 failed. The scan and Codex's `proposeRoom` digests are identical in the browser shims and under Node, for two alignments. Fitted bounds are 0–157.48 × 0–118.11 × 0–98.43 in. Estimates, unresolved flags, quarter turns, capture mode and the curved pantry are covered. Cache: hit, miss on a room change, a new object or another revision; results refused after a folder is reopened. Field readings and the comparison digest match Codex's. The job is unchanged, with no scan data. Wall-coordinate parity covers 128 poses, 48 cabinets and 4 openings in 8 rooms |
| Design panel, overlay, badge, present mode | `npm run build:preview`; `npm run check:browser-exchange` | 48 passed, 0 failed (25 earlier, 23 new). The section appears only with the flag on and opens the folder from Design. It covers: both revisions numbered with the latest picked; alignment stated; estimates beside the design; unresolved geometry listed; readings showing instrument, standing and observer; only the tape-versus-laser width readings flagged; no apply control; the overlay hidden until asked; 3D pixels change and the badge names the scan, revision, alignment and "estimated · read-only"; size labels in plan; turn, superseded revision and as-captured shown; present mode shows nothing; the saved job is unchanged; no page errors |
| Regression (targeted) | `npm test`; `check:workspace`; `check:costs`; `check:design`; `check:presentation`; `check:render` | passed; 97/0; 43/0; 72; 62; 37/37 (renders exclude the reference group) |
| Shell, layout, usability | `check:shell`; `check:layout`; `check:usability` | 131/0; 73/0; 0 findings (45 views) |

Not claimed: real RoomPlan captures from a device, Cabinet Studio Exchange on the Mac, Safari folder picking, or hardware timing. The fitted alignment is the desktop's estimate and is never saved. Each browser suite ran alone against `dist-preview`.

## CS-659 W9 stage 6: revision-based conflict protection and scan-to-design (sprint/ui-workspace, 2026-12-11)

Code at `db3d9a1`. Codex's modules from `31594d1` are used unchanged. All data is synthetic: the "Scan-to-design exchange" fixture is made by Codex's `workspace.mjs`, with a fictional project and field tech. Browser suites ran one at a time against `dist-preview` built from `db3d9a1`; headless Chromium in a Linux container, not the owner's hardware.

**Targeted checks (stage 6)**

| Check | Command | Result |
|---|---|---|
| Conflict protection and apply (Node, browser shims) | `npm run check:exchange` | **130 passed, 0 failed.** 43 new checks: the save-guard decisions; the room-state digest moves with each of 14 room fields, slopes and settings, and with nothing else; the update workflow; the new-room workflow; conflicts; the guard cases; reference-only scans. The update workflow covers: Codex requires reasons; manual readings and estimates are refused; applying takes exactly the chosen verified readings with cabinets kept; provenance; release untouched; the receipt undoes exactly and is refused after a later change; only the room and the record differ; duplicate, stale, project switch, room switch, other-window and tampered applies are refused; the overlay cache is recomputed. The guard cases are a duplicate binding, a retired location, a foreign authority, the placeholder ID, a malformed location, a conflicting binding, a malformed registry and a stale folder |
| Stale windows | `npm run check:persistence` | **19/19** (9 earlier, 10 new): a stale window's change doesn't save over the newer copy; both choices are offered; the work is kept in recovery; "Use the newer version" loses nothing; normal saving resumes; a second conflict in the other direction is handled; "Keep this window's" overwrites only when confirmed |
| In the app | `npm run build:preview`; `npm run check:browser-exchange` | **70/0** (48 earlier, 22 new). Covers: the update preview (Apply disabled, Codex's message, the options, the manual reading disabled); before and after for dimensions and walls; the apply; cabinets kept; provenance; release untouched; Undo and Redo byte for byte; a preview made stale by a change refuses, and is allowed again back at the exact revision; another window's save refuses until a version is chosen; a new room from the mudroom scan is created, bound and recorded with estimated size and door, and removed by one Undo; the unresolved capture stays reference-only |

**Consolidated W9 regression gate** (every suite passed, exit 0)

| Area | Commands | Results |
|---|---|---|
| Types | `npx tsc --noEmit -p .`; `check:portal` | clean; clean |
| Model and figures | `npm test`; `check:workspace`; `check:costs`; `check:design`; `check:drawings`; `check:failures`; `check:construction`; `check:engineering`; `check:furniture`; `check:release`; `check:job-costing`; `check:pricing-version`; `check:components`; `check:shop-drawing`; `check:phase4`; `check:phase5`; `check:phase6` | passed; 97/0; 43/0; 72; 45; 22; 56/0; 35/0; 40/0; 41/0; 30; 41/0; 39; 33; 93; 76; 54 |
| Business and books | `check:business`; `check:audit`; `check:expense-review`; `check:bookkeeping`; `check:clock`; `check:presentation` | 97; 100; 40; 193; 92; 62 |
| Shell, layout, inspector, usability | `check:shell`; `check:layout`; `check:inspector`; `check:usability` | 131/0; 73/0; 197/0; 0 findings (45 views) |
| Design, present, no-WebGL, render, rehearsal | `check:browser-design`; `check:browser-present`; `check:browser-2d`; `check:render`; `rehearsal` | 15/15; 25/25; 15/15; 37/37; passed |
| Saves and storage | `check:browser`; `check:persistence`; `check:browser-expenses`; `check:browser-bankrules` | 16/16; 19/19; 9/9; 9/9 |
| Clock, kiosk, portal, packet, speed | `check:browser-clock`; `check:kiosk`; `check:portal5`; `check:consultation-packet`; `check:performance` | 13/13; 18/18; 46/46; 6/6; 5/5 |

Not rerun in this gate: `review:benchmarks` and the `verify-*.py` scripts, because stage 6 changes no pricing, construction or cut-list code. Not claimed: real RoomPlan captures from a device, Cabinet Studio Exchange on the Mac, Safari, two browsers on different devices (the stale-window guard covers windows of one browser, which share one stored copy), or hardware timing. After each browser run, `docs/development/evidence` was restored and root CSVs were removed.

## CS-660 consolidation readiness (sprint/ui-workspace, 2026-12-11)

The W9 checkpoint is kept as branch `baseline/cs-659-w9-stage6` at `15c9a06`. CS-660 code is in `3427eb6`, `4c0e4ca` and the commit that records this section. All data is synthetic. The fictional job is "Avery Example" at an `example.invalid` address. Browser suites ran one at a time against `dist-preview` built from the final code, in headless Chromium in a Linux container.

**Targeted checks**

| Concern | Command | Result |
|---|---|---|
| Truly simultaneous writes | `npm run check:persistence` | **21/21.** Two fresh pages save at the same planned instant (`fireAt`), 12 rounds. With the IndexedDB compare-and-set register: 0 lost, 12/12 single winners, and the loser is offered both versions. Without IndexedDB (fallback: synchronous check): 12/12 rounds lost one write. This is reported, not hidden; it is the residual race on browsers that refuse IndexedDB. |
| Register rules, provenance, release safeguards, round trips | `npm run check:exchange` | **155/0.** 25 new checks in section 8, plus the one-source check in section 1. Register: token and head rules, including the marker rule for copies written outside the app. Openings from a scan carry per-field standing, captured or assumed; editing a field makes it entered, and the note says "not a field measurement". The application record lists assumed room properties (trim, finishes, floor, ceiling, lights). Release: a measured job is flagged after an apply, with the release record untouched; a job never measured stays open; a released job must be released again; a cabinet over a scanned door is a blocking design check. Round trips: export and normalize, recovery snapshot, alternative duplicate, switching back, re-import with re-apply refused as already applied. |
| In the app | `npm run check:browser-exchange` | **72/0.** Adds the scanned door's provenance and the note shown in Room details. |
| Fictional end-to-end job | `npm run check:e2e` | **15/0.** Consultation, then scan intake (Codex fixture), verified tape and laser readings applied to the kitchen, mudroom created from its scan, cabinetry, estimate (`priceQuote`), customer, shop and install drawing sets, components, cut list, hardware and front requests. Release is refused on scan data alone and allowed after entered measurements, a deposit and client approval. Output goes to `review-build/e2e-fictional/`; the stable summary is `docs/development/evidence/e2e-fictional-summary.json` (15480 sell, 135 components, 69 cut parts, 10 sheets, 5 hardware lines, 3 front requests). |

**Found and fixed:** creating a room from a scan dropped the project's earlier application history (`bindRoom`). The fictional job found this; it is now covered in section 8.

**Benchmarks against the consolidated build:** `npm run review:benchmarks`, then `python3 -I docs/development/verify-{cabinetry,construction,furniture,benchmarks,costs}.py review-build/benchmarks`. 0 failures in each (cabinetry 44 checked; bottoms 38/0; 10 cost benchmarks). The outputs were also regenerated at rc1 `3dd352a` in a separate worktree: all 153 files are identical once generated IDs are masked. Pricing, construction and manufacturing output are unchanged by W9 and CS-660.

**Trial merge** with Codex's mobile head `31594d1`: a local worktree, never pushed. No conflicts. tsc clean; `check:portal` clean; `check:exchange` 155/0, with the one-source check reporting `mobile-exchange/` identical to the vendored copy; `check:e2e` 15/0; `check:clock` 114/114. Codex's Node tests: 34 run, 33 pass, 1 skipped. `check-clock-commissioning.mjs` was not run because it needs Miniflare.

**Consolidated regression gate** (final code; every suite exit 0)

| Area | Commands | Results |
|---|---|---|
| Types | `npx tsc --noEmit -p .`; `check:portal` | clean; clean |
| Exchange and end to end | `check:exchange`; `check:e2e` | 155/0; 15/0 |
| Model and figures | `npm test`; `check:workspace`; `check:costs`; `check:design`; `check:drawings`; `check:failures`; `check:construction`; `check:engineering`; `check:furniture`; `check:release`; `check:job-costing`; `check:pricing-version`; `check:components`; `check:shop-drawing`; `check:phase4`; `check:phase5`; `check:phase6` | passed; 97; 43; 72; 45; 22; 56; 35; 40; 41; 30; 41; 39; 33; 93; 76; 54 |
| Business and books | `check:business`; `check:audit`; `check:expense-review`; `check:bookkeeping`; `check:clock`; `check:presentation` | 97; 100; 40; 193; 92; 62 |
| Shell, layout, inspector, usability | `check:shell`; `check:layout`; `check:inspector`; `check:usability` | 131/0; 73/0; 197/0; 0 findings (45 views) |
| Design, present, no-WebGL, render, rehearsal | `check:browser-design`; `check:browser-present`; `check:browser-2d`; `check:render`; `rehearsal` | 15/15; 25/25; 15/15; 37/37; passed |
| Saves and storage | `check:browser-exchange`; `check:persistence`; `check:browser`; `check:browser-expenses`; `check:browser-bankrules` | 72/0; 21/21; 16/16 (see below); 9/9; 9/9 |
| Clock, kiosk, portal, packet, speed | `check:browser-clock`; `check:kiosk`; `check:portal5`; `check:consultation-packet`; `check:performance` | 13/13; 18/18; 46/46; 6/6; 5/5 |

In the gate run, `check:browser` failed 1 of 16: "storage full" read the status bar 500 ms after the change, before the now-asynchronous save had settled. With a longer wait the status was correct. The test now waits for the save to settle like the other browser suites (`.save-status[data-saving]`); rerun twice, 16/16 both times. No product code changed after the gate. After each browser run, `docs/development/evidence` was restored and root CSVs were removed.

Not claimed: device RoomPlan captures, the Mac exchange app, Safari, writes from two different devices (the register serializes windows of one browser profile), and real merges. No branch was merged, nothing was deployed, and no financial or live customer data was touched.

## CS-660 isolated W9 source integration

The [integration handoff](W9-INTEGRATION-HANDOFF.md#verification-on-the-integration-branch) records tests run from desktop base `a849fb4` with shared source `31594d1`, benchmark equality and the browser launch blockers.

### Persistence, release and gate on `integration/w9` (Claude, 2026-12-12)

Base: desktop `a849fb4`, plus Codex `6a10db0` (shared modules from `31594d1`), `b21457a` and `9727ce2`. Claude's commits on top: `b7a3816` (saves), `48224e5` (manufacturing, revision and cache checks), `e7f2c49` (conditional give-back, unconfirmed copy per window), `47126e3` (portal review), and this evidence commit. All data is synthetic.

**Save safety (closes the review findings):**
- The IndexedDB register record now holds the content it names. The compare-and-set and the content commit in one transaction. If a window closes between the register commit and the local copy, the next start completes the save from the record, after taking a snapshot.
- A failed local write gives the claim back only while that claim is still the head. Otherwise the head is left alone.
- Without IndexedDB, saves go through Web Locks. Without either, a save is written and then checked after 300 ms against the lineage. A lost race becomes a conflict prompt, and the work is kept in a per-window unconfirmed copy. There is no silent last-writer-wins fallback.
- The flush when a window closes also takes a snapshot.

**Manufacturing and provenance:**
- Scanned walls and openings stay open until measured by hand. Provenance never counts as measured.
- A legacy reading carries over only to the original room. Adding a room leaves the release unchanged.
- An exact revision survives export and import. It goes stale after a 1/4" change and applies again after undo. A reopened job that was already applied is refused.
- The overlay and design-check caches refresh across import, room change and undo/redo.

**Targeted tests:**
- `check:exchange` 179/0
- `check:persistence` 34/34. This runs 12 competing-save rounds in each mode (register, Web Locks only, neither) with 0 lost and 0 not kept. It also covers close-straight-after, an interrupted commit, a failed (quota) write followed by another window, and recovery.

**Full gate on the final code:**
- **Non-browser checks:**
  - tsc, `check:portal` and `test` passed.
  - Shared Node tests: 15 passed, 0 failed.
  - Every other non-browser suite passed: e2e 15, workspace 97, costs 43, design 72, drawings 45, failures 22, construction 56, engineering 35, furniture 40, release 41, job-costing 30, pricing-version 41, components 39, shop-drawing 33, phase4 93, phase5 76, phase6 54, business 97, audit 100, expense-review 40, bookkeeping 193, clock 92, presentation 62.
  - Build OK.
- **Browser suites:**
  - Run one at a time against the preview build. Every suite listed here had 0 failures.
  - Results: browser-exchange 72, persistence 34, shell 131, inspector 197, usability 0 findings across 45 views, browser-design 15, browser-present 25, browser-2d 15, render 37, rehearsal passed, browser 16, browser-expenses 9, browser-bankrules 9, browser-clock 13, kiosk 18, portal5 46, consultation-packet 6, performance 5.
- **Not completed:** `check:layout`. In this container its Design inner-tab clicks time out with Chromium at full CPU. The same hang happens at `a849fb4`, which passed 73/0 earlier, so it is an environment problem and not a regression. Rerun it on another host before release.
- **Benchmarks:**
  - `review:benchmarks` exits 0, and the cabinetry, construction and furniture verifiers report 0 failures. Bottoms 38/0. Costs: 10 checked, 0 failures.
  - The output was compared with rc1 `3dd352a` regenerated from source: all 153 files are identical once IDs and timestamps are masked.

**Combined portal worker (trial only, not applied):**
- Codex's portal files were merged with this branch's worker in a scratch worktree, with 0 conflicts.
- Results: portal clean, clock 114, bookkeeping 193, expense-review 40, browser-clock 13, portal5 46.
- Codex's commissioning script passed under Miniflare.
- `check:kiosk` needed a one-line fix (`const m = store.m;`), which was reported to Codex. With it, kiosk passed 18/18.
- The review is in [PORTAL-WORKER-REVIEW.md](integration/PORTAL-WORKER-REVIEW.md).

**Not claimed:**
- Physical devices, Safari, the Mac exchange lane, and `check:layout`.
- Physical commissioning stays with Codex.

## Desktop release candidate 2 (`release/desktop-rc2`)

Branch `release/desktop-rc2`, built from the accepted baseline `integration/w9` at `e48a857`. Checkpoint commits: `9253ed6` (the work), then the commit that adds this section (register fix plus evidence). Fictional data only.

**Testing policy applied:** there is no separate written revision of the testing policy in the repository, so this checkpoint was run as follows:
- targeted tests for each change;
- only the suites affected by the changes in this checkpoint;
- benchmarks, because they guard engineering, pricing, estimating and manufacturing behavior.

Accepted suites that these changes don't touch were not rerun.

**Layout verification (closed):** `check:layout` passed 73/0 on this host.
- Root cause of the earlier "hang": the inner-tab locator matched the 13 hidden category tabs of the Add palette, which are 0×0. Each one waited out a 30-second click timeout.
- Fix: the locator is limited to visible tabs outside the top bar (`scripts/check-layout.ts`). No app change was needed.
- The output includes the unobstructed design area at MacBook 1280×800, 1440×900 and 14" 1512×982, and at iPad landscape and portrait.

**Saves fail closed (RC2):**
- If neither IndexedDB nor Web Locks is available, the shared copy is never written.
- The status bar says "Saving paused · kept in this window", and every change is kept as this window's draft.
- The next window adopts the draft only when the draft builds on the stored copy. Otherwise it is kept as a recovery copy.
- `check:persistence` passed 43/43 (previously 34). New and changed checks:
  - Simultaneous saves with neither: 12 rounds; written 0, paused 24/24, nothing lost.
  - The register and Web Locks modes are unchanged: 12/12 rounds each, lost 0.
  - Fail closed in a single window. A second window leaves the open window's draft alone (heartbeat). Reopening continues the draft without writing the shared copy.
  - Interruption boundaries:
    - Stopped after the change, before its save (a crash, with no unload): the change is continued and saved, and no draft is left.
    - A draft built on an older copy: kept as a recovery copy, never written over the newer copy.
    - Register committed, local copy never written: completed at start (4c).
    - Local copy written, marker not: saving carries on.
    - Saved, but the draft not yet dropped: cleared, with no duplicate recovery copy.
    - A draft whose window is still open (window lock held): left alone.
  - A failed write (storage full) and a register record from the previous build: unchanged and passing.
- `check:exchange` passed 188/0 (previously 179), including the draft-fate rules, roll back and forward, and the claim decision below.

**Defect found and fixed in this checkpoint:**
- The case: the very first save in a browser is interrupted after the register committed it but before the local copy existed.
- What went wrong: the next save of that same content was taken as "already saved", so the local copy was never written. Nothing was lost, because the register and the draft held it, but a reload before the next change would show the older design.
- Fix: `claimDecision` (in `src/model/saveRegister.ts`) writes when the head is already at the content but the local copy is behind.
- Tests: a Node test in `check:exchange` and the browser check "…saved through the coordinated path, leaving no draft". The first run showed this intermittently, depending on whether the closing window's claim committed.

**Compatibility, backups, upgrade and rollback:** `check:compat` passed 6/6 against production `main` (`1f2f6b1`) and rc1 (`3dd352a`), with 5 fictional projects each: the sample, schema-1/2/3 forms, and an RC2 project with the new optional fields.
- Upgrade: the same estimate, parts, hardware, checks and release status.
- Rollback: projects saved by RC2 open in the older build with the same results.
- Roll back and forward: every field is kept, the new ones included.
- The schema stays at version 4.

**Engineering, pricing, estimating and manufacturing behavior unchanged:**
- `review:benchmarks` exits 0.
- The cabinetry, construction and furniture verifiers report 0 failures. Bottoms 38/0. Costs: 10 checked, 0 failures.
- Compared with rc1 `3dd352a` regenerated from source: all 153 files are identical once IDs and timestamps are masked.
- `check:e2e` 15/0.

**Other affected suites:**

| Suite | Result |
|---|---|
| `tsc` | clean |
| `npm test` | exit 0 |
| `check:browser-exchange` | 72/0; the exchange is off by default and the label says to leave it off until physical commissioning is accepted |
| `check:portal` | clean |
| `check:bookkeeping` | 193 |
| `check:expense-review` | 40 |
| `check:clock` | 92 |
| `check:release` | 41 |

**Portal (not deployed):**
- Owner session (`check:owner-session` 31/31): the owner key embedded in the finance forms is replaced by a 15-minute signed, HttpOnly, SameSite=Strict cookie with a CSRF value.
- Migration and rollback rehearsal on fictional data under Miniflare (`scripts/rehearse-portal-migration.mjs`): 12/12, covering production → combined → rollback → combined on one persisted store.
- The combined patch was regenerated and applies cleanly. Its deploy metadata is a proposal and has not been applied.

**Not claimed:**
- Safari, MacBook hardware and the artifact frame's storage behavior. These checks are with Codex (`integration/CODEX-HANDOFF-RC2.md`).
- Physical commissioning. Any deployment or publication.

**Remaining blockers:**
1. Independent review of this checkpoint.
2. Safari and MacBook verification by Codex.
3. Owner approval of Stage A (a separate private trial artifact), then Stage B (cutover). See `release/DESKTOP-RC2.md`.
4. Codex confirms the kiosk test fix.
5. Owner approval to apply the combined portal worker (S3). This is not needed for the desktop release.

## Stage A preparation (`release/desktop-stage-a`, 2026-12-12)

The build under test is RC2 at `ef612d1`, unchanged (provisionally accepted). This branch adds `scripts/stage-a/` and docs only.

- **Regression, change-scoped** (`scripts/stage-a/run.sh verify`): no application path differs from `ef612d1`, so layout, persistence, compatibility and engineering were not rerun, by instruction.
- **Real projects, production vs RC2** (`run.sh compare`): the 19 job designs from the shop's Dropbox, read only and kept outside the repository. Compared on estimate, every part, hardware, checks and release status:
  - 16 identical;
  - 3 differ only in case side and back lengths (+7/16"), under top rails over 2". This is the owner-approved CS-637(B) rule (d15b6c5), which production `main` (1f2f6b1) predates;
  - 0 unexplained.
- **Backup** (`run.sh backup`): archive and manifest written; the archive was re-read and all 19 hashes match.
- **Smoke check of the exact candidate file** (`run.sh smoke`): an empty start and all 19 designs. No page errors, and the layout check finished each time.
- **Build reproducibility:** two builds in the same minute are byte-identical. Builds in different minutes differ only in the embedded build time (`vite.config.ts`). Kept candidate: 4,837,999 bytes, SHA-256 `072f048a2ed1e0b1b8d1e11cec9c9de0d7f8363da1518fff09fc694c041aa26f`.
- **Not claimed:** Safari, MacBook and the Safari artifact frame (with Codex, `integration/CODEX-HANDOFF-STAGE-A.md`). Stage A is not published.

## Stage A publication and Stage B preparation (2026-12-12)

- **Published file:** a private trial artifact, version `1797111037-d947`, from the retained candidate. The SHA-256 was checked before publishing: `072f048a…aa26f`. The existing artifact was not changed.
- **CS-637(B) preservation:** with Top rail lap = 1/16" (the old bottom-reveal value), RC2 reproduces production exactly on all three affected design files (`run.sh compare`: 3/3 identical, every part).
- **Production page file captured for rollback** (read-only): version `1795830276-4571`, 4,436,151 bytes, SHA-256 `c02a90d94d7c56afa58f3e99013d65ae6a9d099db36482c973eba9db4ee9e3a0`. Its embedded build time matches 4037a47, and `src/` is identical between 4037a47 and `main` 1f2f6b1, so the production-vs-RC2 comparison used the right baseline.
- **Not claimed:** Safari, MacBook, iPad, the artifact frame (Codex). Stage B not done.

## Top rail lap in the cabinet section (2026-12-12)

- **Change:** the section's height chain includes the top rail's bottom edge, and the drawing names the lap.
- **New checks in `check:drawings`:**
  - a 6" rail over a dropped case top reads "6" rail laps the top 1/2"";
  - a 1-1/2" rail over a flush top reads 13/16", matching the CS-639 review.
- **Result:** 47/47. `check:shop-drawing` 33/33 and `check:construction` 56/56 are unchanged.
- **Visual check:** the in-fabrication job's tall-cabinet sheet was rendered privately, outside the repository.

## Consolidation and browser parity (2026-12-12)

- **Build manifest:** a `CS_CHANNEL=candidate` build writes `build-manifest.json`. The page carries `#cabinet-studio-build`, which parsed in Chromium as the candidate channel. The File menu shows "Release candidate · <commit> · built <time> UTC" (screenshot, private).
- **Production against the candidate** (Playwright, fictional sample kitchen):
  - no page errors and no horizontal overflow at 1280×800, 1440×900 and 1920×1080 in either build;
  - the design view takes 41/47/60% of the window in production and 47/50/61% in the candidate, and 85% in Focus;
  - production shows the pre-CS-654 interface.
- **Suites:**
  - `npm test`: passed;
  - `check:workspace` 97/0;
  - `check:drawings` 47/0;
  - `check:shop-drawing` 33/0;
  - `check:construction` 56/0;
  - `check:compat`: 6/6 (upgrade, rollback, round trip against `main` 1f2f6b1 and rc1 3dd352a);
  - `check:layout` 73/0. At 1280×800 the design view went from 628×665 with 38% covered (W0 baseline) to 700×690 with 1% covered;
  - `tsc` clean.
- **Real projects (private):** 19 designs, 16 identical to production, 3 differ only by CS-637B, 0 unexplained.
- **CS-637 probe (read-only, fictional):** recorded in `integration/CODEX-HANDOFF-CONSOLIDATION.md`. No geometry was changed.
### Independent CS-637 construction and browser review

The [independent review](integration/CS-637-INDEPENDENT-REVIEW.md) records 9/9 focused geometry checks, 10 matching standard benchmarks and the observed difference between live production and the Stage A RC2 artifact. The signed-in production frame still serves version `1795830276-4571`. The private trial serves `1797111037-d947`. Actual artifact restart persistence and physical fit remain open.

## RC3 integrated verification (2026-12-13)

Candidate `4a0bf91` (Codex's CS-637 corrections merged unchanged; build manifest; one section-dimension implementation).

- **Construction (on the merged tree):** `check:top-rail` 9/9, `check:drawings` 45/45 (Claude's two superseded section checks removed with its annotation), `check:shop-drawing` 33/33, `check:construction` 56/56, `check:costs` 43/43, `check:release` 41/41, `npm test` passed, `tsc` clean.
- **Built file:** `run.sh pair` builds candidate and production from the clean commit. The two differ only in channel and build time, and both pass smoke. Smoke on the exact candidate with the 19 private designs found no start errors.
- **Trial read-back:** the served page contains the candidate file verbatim (SHA-256 match), and its manifest reads channel `candidate`, commit `4a0bf91`.
- **Compatibility:** `check:compat` OK. Projects upgrade, roll back and round-trip against `main` (production source) and rc1. 
- **Gate on the exact candidate file:**
  - `check:workspace` 97/0, `check:exchange` 188/0, `check:persistence` 43/43, `check:e2e` 15/0, `check:clock` 92, `check:shell` 131/0, `check:usability` no findings across 45 tab views.
  - `check:inspector` first failed 159/38. `check:layout` first failed 72/1. Both had one cause: Codex's CS-637 relabel of the top rail lap setting and cabinet field. The fields and the setting are unchanged; only the frozen interface records had the old wording. Fixed in the records, not the app:
    - `check:inspector` has an explicit rename map, still under the frozen record's hash. The field must appear under the new label, and the old label must be gone. Now 235/0.
    - `ui-workspace/inventory-map.json` records both renames.
    - `check:layout` 73/0 after the map entries.
- **Portal suites:** `check:business` 97/97 after the test fix (the test predated the RC2 owner-session sign-in; it failed identically at RC2 `ef612d1`; portal code unchanged). `check:bookkeeping` 193, `check:audit` 100, `check:expense-review` 40, `check:owner-session` 31/0, `check:presentation` 62, `check:job-costing` 30, `check:pricing-version` 41/0, `check:portal` passed.
- **Benchmarks RC2 → RC3** (`review:benchmarks`, 10 designs): estimates, cut lists, materials and labor CSVs are identical. The 6 changed drawing files are explained by Codex's section dimension. `validation.json` and `project.json` differ only by generated ids.
- **Real projects (private, 19 designs):**
  - Against production `1f2f6b1`: 16 identical. 3 differ only by the intended CS-637B correction (the hidden sides and backs under extended rails are 7/16" longer). 0 unexplained.
  - Against RC2: 19/19 identical.
  - No real design has a corner cabinet or a reveal under 1/2", so the corner correction and the new block change no real project.
- **Not verified here:** a real artifact frame across a full Safari quit and relaunch (Codex), the iPad Home Screen (owner device), physical fit.

## Independent RC3 actual-frame verification (2026-12-13)

Safari 27.0 loaded private trial frame `1797161130-a151` at `4a0bf91`. A fictional cabinet rename survived reload and was lost after a full quit and relaunch despite the “On this device” status. Stage B is blocked. The iPad Home Screen gate remains open. Targeted manufacturing, fictional design compatibility and synthetic backup restoration passed. See the [independent verification record](integration/CODEX-RC3-RELEASE-VERIFICATION.md) for exact evidence and test scope.

### RC3 draft acknowledgment and project copy

Native Safari 27.0 local fixtures verified embedded draft status, the held status with both coordination APIs unavailable, and a fictional JSON export/reopen round trip. A separate fixture on a fresh origin verified the mocked artifact download payload. The actual private Safari restart remains a release failure until retested with a corrected candidate. See the [Safari save-loss handoff](integration/CODEX-RC3-SAFARI-SAVE-HANDOFF.md).

## RC3 Safari save fix gate (`367e578`, 2026-12-13)

All browser suites ran one at a time on the exact candidate file (`3f58cbaa…b77a`), served from `dist-preview`.

| Suite | Result |
|---|---|
| `check:artifact-save` | 32/0, including restart restore, adopt, conflict, damaged copy, no database, the in-page Storage check with no native dialog, and the inline "Replace it" |
| `check:persistence` | 43/43 |
| `check:exchange` | 188/0 |
| `check:e2e` | 15/0 |
| `check:workspace` | 97/0 |
| `check:compat` | OK |
| `check:shell` | 131/0 |
| `check:usability` | no findings across 45 tab views |
| `check:inspector` | 235/0 |
| `check:layout` | 73/0 |
| `npm test` | passed |
| `check:artifact-copy` | 44/0 |

**Private trial `1797178692-c5fa`:** the candidate is verbatim at offset 531 inside the 546-byte wrapper; the manifest reads `367e578`, candidate, `dirty: false`.

**Native Safari 27.0 (Codex) on the previous frame `1797174513-bf6e`:** the change survived a quit and relaunch. **Not verified here:** the Codex re-check on the new frame, and the iPad Home Screen.

## Independent compact shop packet review

At `0459811d9662cd486741431826495b49f83af497`, 14 independent fictional assertions passed and two fail on drawing-group handing and part label identity. Inspected actual Letter and Tabloid PDFs and reconciled the pilot parts against the same saved revision. Reproduction and print limitations are in the [independent recheck](integration/CODEX-COMPACT-SHOP-PACKET-RECHECK.md).
