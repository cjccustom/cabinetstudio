## CS-678 house floor plans: first draft (2027-01-01)

Branch `feature/house-plans` (base 2f11c04). New `src/model/house.ts` (walls at any angle with thickness and status, openings, fixtures, rooms, dimensions with a source and status, plan checks, feet-and-inches) and `src/drawings/housePlan.ts` (existing/demolition and proposed plans at 1/4" = 1'-0" on an 11 x 17 sheet with legend, notes and title block). `scripts/check-house.ts` on a made-up plan: `npm run check:house` 31 pass; `npm test` passes; tsc clean. The permit job's plan is private, outside the repository. Not yet in the app UI; no DXF yet. Next: owner review of the draft, then the site visit, then UI entry and DXF.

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

## 2026-11-29 — work package 6.1b (CS-601, CS-602)

- **Baseline:** 0e0151f, approved by the owner. 6.1a was provisionally accepted; the strict drawing-approval policy is approved.
- **Branch:** `sprint/furniture-components`. Nothing is pushed, merged or deployed. GitHub is still restricted and was not retried.
- **Commits:**
  - 9ab7534 CURRENT-SPRINT.md for 6.1b.
  - 5836fe2 CS-601 exact components.
  - 42f681b CS-602 hardware counts.
  - ee9e2f9 `check:furniture` and `verify-furniture.py`.
  - The docs commit that records this entry is the last safe commit.
- **Changed files:**
  - `src/model/tableParts.ts`, `pieceEdits.ts`, `casePiece.ts`, `bed.ts`, `pieceEngineering.ts`, `quote.ts` (the `furnitureComponents2` setting and `FURNITURE_COMPONENTS_AT`);
  - `src/ui/PieceEditor.tsx`;
  - `scripts/check-model.ts`, `scripts/check-furniture.ts` (new), `package.json`;
  - `docs/development/verify-furniture.py` (new), `CURRENT-SPRINT.md`, `ISSUE-REGISTER.md`, `VERIFICATION.md`, `PROGRESS.md`.
- **Tests:**
  - `check:furniture` 40 passed;
  - `test`: all passed;
  - `check:design` 72, `check:audit` 100, `check:drawings` 43, `check:phase4` 93, `check:phase5` 76, `check:phase6` 54, `check:release` 41;
  - `tsc` clean;
  - `verify-furniture.py` 10/10, and `verify-benchmarks.py` passes;
  - estimates priced as signed are identical to 0e0151f for 8 fixtures.
- **Fixtures:** only benchmarks 06 and 09 were regenerated.
- **Risks:**
  - `FURNITURE_COMPONENTS_AT` is set to 2026-11-29 12:00 UTC. A proposal published between then and deployment will be estimated the new way. The owner can set it to the deploy time when approving deployment.
  - Saved edits keyed `Drawer front#0` on a bed with several drawers used to apply to every front. They now apply to the first only, which is what the key always meant.
- **Next action:** independent verification of CS-601 and CS-602 against `check:furniture`, `verify-furniture.py` and the 06/09 fixtures. CS-603 and CS-604 come next only if commissioned.

## 2026-11-29 — work package 6.1c (CS-603, CS-604, CS-611)

- **Baseline:** 41a9eb1, approved by the owner. CS-601 and CS-602 are provisionally accepted.
- **Branch:** `sprint/furniture-construction`. Nothing is pushed, merged or deployed; GitHub is still restricted and was not retried.
- **Commits:**
  - 92600e2 CS-611, calculation versions kept on the job.
  - 196663a CS-603 and CS-604, the manufacturing construction.
  - 46a3a1f `check:construction`, `verify-construction.py` and the exports.
  - The docs commit that records this entry is the last safe commit.
- **Changed files:**
  - `src/model/quote.ts`, `src/store.ts`, `src/ui/Quote.tsx` (CS-611);
  - `src/model/pieceConstruction.ts` (new), `pieceEngineering.ts`, `casePiece.ts` (`caseFronts`, `CASE_DIMS`), `bed.ts` (`BED_DIMS`), `src/drawings/pieceEngineeringDoc.ts`, `src/ui/FurnitureBuilder.tsx`;
  - `scripts/check-construction.ts`, `scripts/check-pricing-version.ts` (new), `check-furniture.ts`, `check-phase6.ts`, `scripts/review/benchmarks.ts`, `package.json`;
  - `docs/development/verify-construction.py` (new), `verify-furniture.py`, CURRENT-SPRINT.md, ISSUE-REGISTER.md, VERIFICATION.md, PROGRESS.md.
- **Tests:**
  - `check:construction` 56, `check:pricing-version` 41, `check:furniture` 40;
  - `test`: all passed;
  - `check:phase6` 54, `check:phase5` 76, `check:phase4` 93, `check:drawings` 43, `check:design` 72, `check:audit` 100, `check:release` 41, `check:portal5` 46;
  - `rehearsal` passed;
  - `tsc` clean;
  - `verify-construction.py` 31/31, `verify-furniture.py` 10/10, and `verify-benchmarks.py` passes;
  - selling estimates identical to 41a9eb1 for 22 fixture-and-state pairs.
- **Fixtures:** only benchmarks 06, 08 and 09 were regenerated.
- **ID note:** the owner's "CS-610" is registered as CS-611, because CS-610 was already the sample-presentation finding.
- **Owner decisions:**
  - **CS-611 residual:** jobs published after the paint or case-finish change and signed before deployment keep the earlier rates; the Quote control moves one on.
  - **Construction choices:** confirm the shop rules, for example dovetail drawer boxes bought from Eagle, 2-1/4" five-piece rails, and drawer boxes 1" smaller than the opening. The buffet's 4-7/8" five-piece drawer fronts leave a 3/8" panel, which the check reports.
- **Next action:** independent verification of CS-603, CS-604 and CS-611 against `check:construction`, `check:pricing-version`, `verify-construction.py` and the 06/08/09 fixtures.

## 2026-11-29 — work package 6.2 (engineering verification: CS-612, CS-615, CS-616; CS-613 and CS-614 registered)

- **Baseline:** 1ee3063, approved by the owner. CS-603, CS-604 and CS-611 are provisionally accepted.
- **Branch:** `sprint/engineering-verification`. Nothing is pushed, merged or deployed; GitHub is still restricted and was not retried.
- **Commits:**
  - 23146e5 CS-616, countertop overhang from the fronts' face.
  - fb5bbc5 CS-612 and CS-615.
  - 96c61e1 `check:engineering` and `verify-cabinetry.py`.
  - The docs commit that records this entry is the last safe commit.
- **Changed files:**
  - CS-616: `src/model/types.ts`, `defaults.ts`, `parts.ts`, `corner.ts`, `doorSwing.ts`, `src/store.ts`, `src/ui/Quote.tsx`;
  - CS-612, CS-615: `src/model/casePiece.ts`, `pieceConstruction.ts`, `pieceEngineering.ts`, `src/ui/FurnitureBuilder.tsx`;
  - tests: `scripts/check-engineering.ts` (new), `check-construction.ts`, `check-furniture.ts`, `package.json`;
  - verifiers: `docs/development/verify-cabinetry.py` (new), `verify-construction.py`;
  - documents: CURRENT-SPRINT.md, ISSUE-REGISTER.md, VERIFICATION.md, PROGRESS.md.
- **Tests:**
  - `check:engineering` 30, `check:construction` 56, `check:furniture` 40, `check:pricing-version` 41, `check:release` 41;
  - `test`: all passed;
  - `check:phase6` 54, `check:phase5` 76, `check:phase4` 93, `check:drawings` 43, `check:design` 72, `check:audit` 100;
  - `tsc` clean;
  - `verify-cabinetry.py` 0 failures on 502 parts, `verify-construction.py` 0, `verify-furniture.py` 0, and `verify-benchmarks.py` passes.
- **Fixtures:** 02, 06 and 09 were regenerated, plus 10's `validation.json` and `inputs.md`.
- **Findings:**
  - The cabinetry engineering matched every stated rule except the inset countertop (CS-616).
  - No other discrepancies, so nothing else was changed.
  - CS-613 and CS-614 are registered and retained.
- **ID note:** CS-616 is a new finding from this package, at the next free ID.
- **Owner decisions:**
  - Confirm the slide defaults: side mount on overlay furniture, Tandem on inset.
  - Other slides (Blum Movento, other side mounts) need the manufacturer's deductions added to the verified table before they're offered.
  - The new door-swing warning in benchmark 10 is a real design point for that layout.
- **Next action:** independent verification of CS-612, CS-615 and CS-616. Then 6.3 (CS-613) if commissioned.

## 2026-11-29 — work package 6.3 (CS-605, CS-607, CS-613; the owner's Tandem amendment to CS-612; CS-617 to CS-621 registered)

- **Baseline:** 418c2fc, approved by the owner. CS-612, CS-615 and CS-616 are provisionally accepted.
- **Branch:** `sprint/cost-reconciliation`. Nothing is pushed, merged or deployed; GitHub is still restricted and was not retried.
- **Commits:**
  - a38de9b Tandem 563H/563F.
  - 635d6e5 CS-613.
  - 5d1ab5f CS-605.
  - c6181ca CS-607.
  - ad27e14 `check:costs` and `verify-costs.py`.
  - The docs commit that records this entry is the last safe commit.
- **Changed files:**
  - `src/model/eagle.ts`, `casePiece.ts`, `pieceConstruction.ts`, `pieceEngineering.ts`, `types.ts`, `defaults.ts`, `src/ui/FurnitureBuilder.tsx`, `src/ui/Sidebar.tsx` (CS-612);
  - `src/model/quote.ts`, `ledger.ts`, `alternatives.ts`, `src/drawings/pieceEngineeringDoc.ts`, `src/ui/Quote.tsx`, `src/styles.css` (CS-613);
  - `src/model/costReconciliation.ts` (new), `src/ui/JobBusiness.tsx`, `scripts/review/benchmarks.ts`, `scripts/review/costReport.ts` (new) (CS-605);
  - `scripts/review/build.ts`, `package.ts` (CS-607);
  - `scripts/check-costs.ts` (new), `check-engineering.ts`, `check-construction.ts`, `check-furniture.ts`, `package.json`;
  - `docs/development/verify-costs.py` (new), `verify-construction.py`, and the four documents.
- **Tests:**
  - `check:costs` 42, `check:engineering` 35, `check:construction` 56, `check:furniture` 40, `check:pricing-version` 41, `check:release` 41;
  - `check:business` 97, `check:portal5` 46, `check:failures` 22, `check:portal` clean;
  - `test` and phases 4–6 passed, `check:drawings` 43, `check:design` 72, `check:audit` 100;
  - `tsc` clean;
  - all five Python checkers pass;
  - selling estimates of all ten benchmarks identical.
- **Owner decisions:**
  - **CS-618:** Eagle's 3/8" against Blum's 13/32" for 5/8" sides on cabinetry orders.
  - **Overhead rate:** set it under Job & clock: Costs, for profit after overhead.
  - **Benchmark plywood:** price the sheet plywood (price book) so 06, 08 and 09 are complete.
  - **Review build:** it notes a gmail-style address and a library author's address that were already in the app bundle before 6.3, not in this delivery. Worth a look before the next review package.
- **Next action:** independent verification of CS-605, CS-607, CS-613 and the CS-612 amendment.

## 2026-11-30 — GitHub synchronization checkpoint (no code changes)

- **GitHub:** still blocked for this session. `git ls-remote origin` returns 403 "GitHub authentication required"; the GitHub connector doesn't connect. Tried once, not retried.
- **Local history:** verified. `git fsck` is clean; `main` 1f2f6b1 → `phase-6` 132cd4a → `sprint/release-integrity` 0e0151f → `sprint/furniture-components` 41a9eb1 → `sprint/furniture-construction` 1ee3063 → `sprint/engineering-verification` 418c2fc → `sprint/cost-reconciliation` 74a9e14 form one linear chain (33 commits after 1f2f6b1).
- **Divergence:** none. At the last successful fetch, GitHub had `main` 1f2f6b1 and `phase-6` 2e2417e, which is an ancestor of every local desktop branch. The five `sprint/…` branches don't exist there yet.
- **Exported:** a bundle of `phase-6` and the five sprint branches, prerequisite 2e2417e (outside the repository, with the delivery).
- **Mobile:** mobile branches are left untouched; mobile is now developed separately by Codex.
- **Pushed, merged, deployed:** none.
- **Last safe commit:** this docs commit on `sprint/cost-reconciliation`.
- **Tests:** none (documentation only).
- **Next action:**
  - once GitHub is reconnected, push `phase-6` (fast-forward) and the five sprint branches without force, and verify the remote hashes;
  - then the independent verification of 6.3.

## 2026-11-30 — work package 6.4 (CS-610; CS-622 found and fixed; P5 output acceptance; presentation contract)

- **Base:** 19cbdd8. The change from 74a9e14 is one PROGRESS.md entry, recorded in CURRENT-SPRINT.md.
- **Branch:** `sprint/customer-presentation`. Local only: not pushed (it goes to GitHub only when you instruct), not merged, not deployed.
- **GitHub synchronization (owner-instructed, during 6.4):**
  - `phase-6` 132cd4a, `sprint/release-integrity` 0e0151f, `sprint/furniture-components` 41a9eb1, `sprint/furniture-construction` 1ee3063, `sprint/engineering-verification` 418c2fc and `sprint/cost-reconciliation` 19cbdd8 were pushed atomically, with no force.
  - Before the push: GitHub's `phase-6` (2e2417e) was confirmed an ancestor, `git fsck` was clean and the bundle verified.
  - Afterwards, each remote hash was confirmed equal to the local one.
  - Mobile and 6.4 branches were not pushed.
- **Commits:**
  - 0819198 6.4: CURRENT-SPRINT.md (customer-facing quality), with the change record 74a9e14..19cbdd8
  - 6339807 CS-610, approved visuals: cover picture, design and presentation references, current pictures only, denser layout
  - 50cf387 Portal: the priced designs carry the design reference the presentation shows
  - a6b9a37 check:presentation (49): provenance, current pictures, cover, layout, data contract, P5 output checks, portal reference, PDF/offline/phone
  - 6fd8419 CS-610: every room's walls in the presentation's drawings; the fine print before the drawings (no near-empty last page)
  - fc0ff3c Review: real model renderings for the representative presentations (review:renders); packages with drawings, data, PDF pages and screenshots; presentation contract; CS-610 and CS-622 in the register
  - ec7fc6e CS-622: each picture stamped with the design it shows; out-of-date checked per alternative
  - 52a8588 CS-610: no picture shown twice, side-by-side in the same light, 'Your design' for one design, captions name the design once, headings kept with their scope
  - The last commit on the branch (the review README's one-design wording and this line) is the last safe commit.
- **Changed files:**
  - `src/model/presentation.ts` (references, current pictures, cover, layout, JSON, log);
  - `src/drawings/presentationDrawings.ts` (new);
  - `src/model/rendering.ts` (`designKeyFor`, out-of-date per alternative);
  - `src/ui/DesignRender.tsx` (the stamp, re-render with alternative);
  - `src/ui/PresentationPlan.tsx` (cover picker, held-back note, log);
  - `src/ui/Present.tsx` (references);
  - `src/ui/PortalShowroom.tsx`, `portal/src/showroom.ts`, `portal/src/worker.ts` (portal reference);
  - `scripts/check-presentation.ts` (new), `scripts/check-phase5.ts` (fixture keys), `scripts/review/renders.ts` (new), `scripts/review/package.ts`, `scripts/review/build.ts`;
  - `package.json`, `.gitignore` (review-renders/);
  - `docs/development/PRESENTATION-CONTRACT.md` (new), CURRENT-SPRINT.md, ISSUE-REGISTER.md, VERIFICATION.md, this file.
- **Tests:**
  - `check:presentation` 59, `check:browser-present` 25;
  - `check:phase5` 76, `check:phase6` 54, `check:portal5` 46, `check:portal` clean;
  - `test`, phase 4, drawings, design, audit, release, pricing-version, business, failures, costs, engineering, construction, furniture and clock all passed;
  - the five Python verifiers pass;
  - the ten benchmarks' selling estimates are identical to 6.3;
  - `tsc` clean.
- **Owner decisions and notes:**
  - **CS-622 migration:** alternative pictures made by earlier versions are held back from customer presentations until rendered again (Photo render, "Every alternative"). Existing jobs with alternative pictures need that once.
  - **Cover picture:** the presentation set-up has a cover picker. The default is the first model rendering.
  - **Physical print:** a print on paper and presentation-grade (path-traced) renders on a real GPU remain to be checked (6.7).
- **Next action:** independent verification of 6.4 (CS-610, CS-622, P5 output acceptance). Push `sprint/customer-presentation` only when instructed.

## 2026-11-30 — work package 6.5 (usability: CS-627, CS-628; CS-623 to CS-626 and CS-629 registered)

- **6.4 synchronized first:** `sprint/customer-presentation` was pushed at f814eb3 as a new branch with an explicit ref and no force. The remote hash was confirmed.
- **Base:** f814eb3.
- **Branch:** `sprint/usability`, pushed for review. Not merged, not deployed.
- **Commits:**
  - d7eb851 CS-627 and `check:usability`;
  - e9cd98a CS-628;
  - the documentation and handoff commit, the last safe commit.
- **Changed files:**
  - `src/styles.css`, `src/ui/Business.tsx`, `Clients.tsx`, `Cutlist.tsx`, `Drawings.tsx`, `RoomTabs.tsx`, `scripts/check-usability.ts` (new), `package.json` (CS-627);
  - `src/model/presentation.ts`, `src/model/rendering.ts`, `src/ui/PresentationPlan.tsx`, `scripts/check-presentation.ts`, `scripts/browser-present.ts` (CS-628);
  - documents: CURRENT-SPRINT.md, ISSUE-REGISTER.md, VERIFICATION.md, this file, HANDOFF.md, `evidence/6.5/`.
- **Tests:** `check:usability` 0 findings in 39 views, `check:presentation` 62, `check:browser-present` 25, `check:phase5` 76, `check:phase6` 54, `test`, `tsc` clean.
- **Owner notes:**
  - **Older pictures:** model renderings with no design key are now held back from customer presentations until you mark them "Checked: it matches the design" or render them again.
  - **Cost findings:** CS-623 to CS-626 are scheduled before final integration.
- **Next action:** independent review of 6.5 on GitHub. 6.6 starts only when you approve it.

## 2026-11-30 — work package 6.6a (render cancellation and camera framing: CS-630; CS-629 framing)

- **Base:** 1d33f19.
- **Branch:** `sprint/render-quality`, pushed for review. Not merged, not deployed.
- **Commits:** the code commit and the documentation commit. The last is the last safe commit.
- **Tests:** `check:render` 25, `tsc` clean. No other suites, as instructed; the changed code is the render dialog, the renderers and the composer.
- **Owner notes:**
  - **Stopping a render:** "Cancel now" discards the picture in progress, and "Stop after this one" finishes it and skips the rest.
  - **Shallow rooms:** a room too shallow for a whole straight-on view now says so.
- **Next action:** independent review. The proposed next 6.6 tasks start only when you start them.

## 2026-11-30 — 6.6a closeout (f9846f7, be12ff6) and 6.6b component materials and grain (0938754)

- **Base:** 31966b9.
- **Branch:** `sprint/component-materials`, pushed for review. Not merged, not deployed.
- **Commits:** the 6.6a closeout (its own commit), 6.6b, then documentation. The last is the last safe commit.
- **Tests:** `check:render` 37, `check:components` 23, `check:furniture` 40, `check:construction` 56, `check:engineering` 35, `check:costs` 42, `check:pricing-version` 41, `check:phase6` 54, `test`, `tsc` clean.
- **Owner notes:**
  - **New editor section:** "Materials by part" in the table and case editors.
  - **CS-631:** the double-counted case fronts in the default estimate is for your decision.
  - **Beds:** still one species.
- **Next action:** independent review. No next assignment without you.

## 2026-11-30 — 6.6b closeout (CS-632 fixed; CS-631 investigated; CS-633 registered)

- **Base:** c2bd6e1.
- **Branch:** `sprint/component-materials`.
- **Commits:** 3912f0d (code), then the documentation commit, which is the last safe commit.
- **Tests:** `check:components` 26, prior-commit comparison byte-identical, `check:furniture` 40, `check:construction` 56, `check:engineering` 35, `check:costs` 42, `check:pricing-version` 41, `check:phase6` 54, `test`, `tsc`.
- **Owner decisions:**
  - **CS-631:** approve calculation 2 for new estimates (impact in the analysis), and say which description of the solid grade is intended.
  - **CS-633:** the table lumber omissions.
- **Beds:** still open.
- **Next action:** independent review. No next work package without you.

## 2026-11-30 — 6.6b final closeout (CS-634; CS-631 and CS-633 as calculation version 2)

- **Base:** 06eb96c.
- **Commits:** 6eed2e3 (code), then the documentation commit, which is the last safe commit.
- **Tests:** `check:components` 39, comparison with 06eb96c (identical except the intended flag), `check:construction` 56, `check:furniture` 40, `check:engineering` 35, `check:costs` 42, `check:pricing-version` 41, `check:phase6` 54, `test`, `tsc`.
- **Owner decisions:**
  - approve calculation 2 as the default for new estimates, for case materials (CS-631) and table materials (CS-633), with the impacts in the analysis;
  - confirm hybrid as the default for new solid pieces;
  - choose methods for existing solid pieces.
- **Beds:** still open.
- **Next action:** independent review. Nothing further without you.

## 2026-11-30 — 6.6c-A (cabinet shop drawing front elevation, CS-635)

- **Base:** 5acabe7. **Branch:** `sprint/cabinet-shop-drawings`.
- **Commits:** d5f102e (code), then the documentation commit, which is the last safe commit.
- **Changed:**
  - `src/drawings/views.ts` (`frontElevation`), `src/drawings/sheets.ts` (the sheet);
  - `scripts/check-shop-drawing.ts`, `scripts/check-model.ts` (sheet count), `scripts/review/shop-drawing-sample.ts`, `package.json`;
  - docs and `evidence/6.6c-A/`.
- **Tests:** `check:shop-drawing` 33, `npm test`, `check:drawings` 43, `tsc`.
- **Next action:** independent review. Then, per the coordination branch, QuickBooks read-only integration. Nothing further without approval.

## 2026-11-30 — 7A (read-only expense review, CS-636)

- **Base:** e46d798. **Branch:** `sprint/bookkeeping-review`.
- **Commits:** f0b8c65 (code), then the documentation commit, which is the last safe commit.
- **Changed:**
  - `src/model/expenseReview.ts` (new);
  - `src/shop/shop.ts` (`expenseReview`, saved like the baseline);
  - `src/ui/Business.tsx` (Expense review part);
  - `scripts/check-expense-review.ts`, `package.json`;
  - `evidence/7A/fictional-expense-transactions.json`, docs.
- **Tests:** `check:expense-review` 20, `check:business` 97, `tsc`.
- **Next action:** independent review. Then the owner tries it with one real export, kept off GitHub. Nothing further without approval.

## 2026-11-30 — 7A closeout (financial import safety)

- **Base:** e7dc2ab. **Branch:** `sprint/bookkeeping-review`.
- **Commits:** f1bebf5 (code), then the documentation commit, which is the last safe commit.
- **Changed:**
  - `src/model/expenseReview.ts`;
  - `src/shop/expenseStore.ts` (new, private local);
  - `src/shop/shop.ts` (reverted to the pre-7A version: no shared storage);
  - `src/ui/Business.tsx`;
  - `scripts/check-expense-review.ts`, `scripts/browser-expenses.ts` (new), `package.json`;
  - `evidence/7A/`.
- **Tests:** `check:expense-review` 40, `check:browser-expenses` 9 (after `build:preview`), `check:business` 97, `tsc`.
- **Next action:** owner answers whether the backlog is posted or unposted. Then independent review. No further bookkeeping UI until then.

## 2026-11-30 — Owner answer to the 7A question

- **Answer:** "Uncategorized or pending". The backlog is both posted purchases in uncategorized accounts and unposted bank-feed lines ("For review").
- **Posted uncategorized:** covered by CS-636.
- **Pending bank-feed lines:** not reachable through the QuickBooks API the connector reads.
- **Possible path, unverified:** the bank's or card's own statement export, imported read-only and matched against posted purchases. This is new scope and needs a coordination assignment.
- **Nothing built.** The last safe commit is unchanged apart from this note.

## 2026-12-01 — Consultation readiness (urgent, owner-started)

- **Base:** c7a34ca. **Branch:** `sprint/consultation-ready`.
- **Added:**
  - `scripts/consultation-packet.ts`: an offline iPad packet from a job's design and its sent proposal. It reuses `customerSet`, the meeting screen's `siteChecks` and `utilityKinds`, and the PDF print path. It produces the proposal as sent (byte copy and PDF), the drawings PDF, a Pencil worksheet PDF, a site photos PDF, the design backup and a manifest. It reads the job only, and checks the copies by hash.
  - `scripts/check-consultation-packet.ts`, with fictional data only.
- **Tests:** `check:consultation-packet` 6; `tsc`.
- **The owner's real packet:** built privately outside the repository and sent to the owner directly. No customer data is in git.
- **Why PDFs:** offline use on the iPad relies on PDFs in Files with Pencil markup, because HTML files opened from Files don't run scripts. The Meeting screen in the app remains the online path.
- **Next action:** after the visit, enter the notes in the Meeting screen. Any change becomes a revised proposal; v1 stays as sent.

## 2026-12-01 — CS-623 to CS-626 (job costing integrity)

- **Base:** 166fb0f. `sprint/consultation-ready` is preserved unchanged.
- **Branch:** `sprint/job-costing`.
- **Commits:** 56d8123 (code), then the documentation commit, which is the last safe commit.
- **Changed:**
  - `src/model/ledger.ts`, `src/model/costReconciliation.ts`, `src/model/procurement.ts` (optional `category`);
  - `src/ui/JobBusiness.tsx`, `src/ui/Planning.tsx`, `src/ui/Business.tsx`;
  - `scripts/check-job-costing.ts` (new), `scripts/check-costs.ts`, `scripts/review/costReport.ts`, `package.json`.
- **Tests:** `check:job-costing` 23, `check:costs` 43, `check:phase4` 93, `test`, `check:business` 97, `check:construction` 56, `check:pricing-version` 41, `tsc`.
- **Next action:** independent review. Open follow-ups: category pickers on expenses and orders; overhead already stored as 0 by earlier saves.

## 2026-12-01 — Backlog: field findings and requirements

- **Registered:**
  - CS-637: short case parts (priority 1, with a hypothesis and a measurement request);
  - CS-638: framing drawings regenerated (priority 2);
  - CS-639: Job W output review;
  - CS-640: Molding Profile Studio.
- **No code changed.**
- **Privacy note:** older code and tests contain real client names (for example in `scripts/check-model.ts`). Replacing them with fictional ones is recommended, with the owner's approval.
- **Next action:** the owner's measurements for CS-637.

## 2026-12-01 — CS-637 investigation, first pass

- **Measurements recorded:** from the owner.
- **Job P's design:** read privately; nothing saved to the repository.
- **Finding (A):** the model's depths are self-consistent. The "short to the back" hypothesis is ruled out, and the cause remains open, with four questions to the owner.
- **Finding (B):** the case top is offset from the top rail by only the shared 1/16" bottom reveal; the owner needed 1/2". A separate top lap setting is proposed, pending confirmation.
- **No code changed.**

## 2026-12-01 — CS-637 (B) fixed; CS-639 first comparison

- **CS-637 (B):** the case top rule (d15b6c5), with regression tests. `npm test`, `check:drawings` 43, `check:construction` 56 and `check:costs` 43 pass. Prices are unchanged.
- **CS-639:** Job W's outputs compared between the deployed version (1f2f6b1) and d15b6c5. Prices, cut sizes, customer and install sets, and furniture are unchanged. The shop set gains a front elevation sheet per cabinet group, and the wall-cabinet tops move to rabbets.
- **Next action:** the owner reviews the wall-cabinet side layouts. CS-637 (A) is still open. CS-638 (Job P fireplace and soffit framing) is next.

## 2026-12-01 — CS-638 delivered; CS-637B consistency; CS-639 complete; job-costing closeout

- **Branch:** `sprint/job-costing`, from 196e4e2.
- **Commits:**
  - 67d2a9a and 693cf3b: the soffit rule;
  - 60d6c66: CS-637B drawing consistency;
  - 9b12438: the job-costing closeout;
  - then this documentation commit, which is the last safe commit.
- **CS-638:** rev 2 framing drawings and the superseded rev 1, sent to the owner privately; not in the repository; not in Dropbox without approval.
- **Tests:** `npm test`, `check:drawings` 43, `check:construction` 56, `check:shop-drawing` 33, `check:job-costing` 30, `check:costs` 43, `check:phase4` 93, `check:business` 97, `check:pricing-version` 41, `tsc`; `build:preview` and `check:browser-expenses` 9.
- **Open:**
  - CS-637A (the sides' as-cut depth);
  - the fireplace clearances (needs the insert's installation manual);
  - a visual check of the new costs controls in the browser.
- **Next action:** owner review. No merge or deployment.

## 2026-12-01 — Phase 7B, first increment (bookkeeping automation)

- **Base:** 5f1397c. **Branch:** `sprint/bookkeeping-automation`.
- **Added:**
  - `portal/src/recat.ts`;
  - connector tools and the `/fin/review` page (`fin.ts`, `worker.ts`);
  - `src/model/categoryRules.ts`;
  - `scripts/check-bookkeeping.ts` (27);
  - `evidence/7B/FEASIBILITY.md`.
- **Tests:** `check:bookkeeping` 27, `check:expense-review` 40, `check:portal`, `tsc`.
- **Not deployed;** no live QuickBooks calls; synthetic data only.
- **Carried open:** CS-637A; the fireplace clearances (installation manual); the visual check of the job-costing controls.
- **Next action:** the owner's actions in HANDOFF.md.

## 2026-12-01 — 7B review fixes and pending bank feed

- **Base:** c449d0b.
- **Changed:**
  - `portal/src/recat.ts` (rewritten), `portal/src/recatDO.ts` (new), `fin.ts`, `worker.ts`, `store.ts`;
  - `src/model/categoryRules.ts` (bank rules), `src/model/bankFeed.ts` (new), `src/shop/bankRulesStore.ts` (new), `src/ui/Business.tsx` (Bank rules);
  - tests;
  - `evidence/7B/SANDBOX-COMMISSIONING.md`.
- **Tests:** `check:bookkeeping` 46, `check:browser-bankrules` 8 (after `build:preview`), `check:expense-review` 40, `check:business` 97, `check:portal`, `tsc`.
- **Not deployed;** no live calls; synthetic data only.
- **Next action:** owner approval of the sandbox commissioning, and the owner's bank-rules export to match the import file.

## 2026-12-01 — Library pilasters on the baseboard; Job P revision (private)

- **Branch:** `sprint/library-pilasters`, from cd29313.
- **Code:** 92afc92 and 8afcd4e.
- **Model:**
  - `seat`: a pilaster stands on the run's baseboard, with a plinth block the wrap's width in front, and the base cap still wraps it;
  - the soffit's layer 2 is ripped from 2x6 when it's deeper than a 2x4;
  - letter paper: a pilaster's order of work goes under its parts, and the beam section's callouts stay on the sheet.
- **Tests:** `npm test`, `check:drawings` 45, `check:construction` 56, `check:shop-drawing` 33.
- **Job P's rev 1** (pilasters and coffered ceiling; ceiling 105", coffers 4-3/4", 1-1/2" exposed rails, A&M 5728 pediment): built from a private copy of the design and delivered privately. The design file in the client folder is unchanged.
- **Open:**
  - the fireplace and soffit framing drawings (rev 2) assume the old 104-1/4" ceiling, so they need rev 3;
  - the old remote branch name holding a client name needs deleting by the owner;
  - the older test files still hold real client names.
- **Update:** Job P's fireplace and soffit framing rev 3 (ceiling 105") built privately and delivered with the pilaster set, letter size. The changes:
  - the upper chimney box is 3/4" taller (back studs 55", front studs 52");
  - soffit layer 2 is 4-1/4", from 2x6 ripped;
  - the stud order is now 12 2x4 × 10' plus 4 2x6 × 8'.

  Rev 2 is kept, stamped SUPERSEDED. No code changed for it.

- **Update:** Job P pilasters rev 2 (the frame continues to the picture moulding with a 4-1/4" top rail) committed at ea935a4 and delivered privately.

## 2026-12-01 — Phase 7C, QuickBooks automation and financial integrity (start)

- **Branch:** `sprint/bookkeeping-7c`, from ea935a4. Commits 3108bf4, plus the 7C rules commit (see `git log`).
- **Sandbox:**
  - `scripts/deploy-portal-sandbox.sh` deployed the separate worker `cjc-portal-sandbox`: its own KV and Durable Objects, `QB_ENV=sandbox`; production untouched;
  - `sandbox_inject_fault` (sandbox company only) drops a write's response after QuickBooks applies it, to test uncertain outcomes for real;
  - waiting on the owner's secrets and the Intuit sandbox company.
- **Bank rules:**
  - `src/model/qboRuleSheet.ts` (parse, analyze, convert) and `tools/qbo-rules/make_xls.py` (write, dump, same);
  - the format is in `evidence/7C/BANK-RULES-FORMAT.md`;
  - the real export round-trips exactly;
  - the private review proposes 34 rules from 55: 10 duplicates or merges removed, 11 held for the owner's decision, auto-confirm off. It stays private, outside the repository.
- **Backlog:** CS-642 to CS-652 registered.
- **Tests:** `check:bookkeeping` 61, `tsc`.
- **Not done:**
  - the real sandbox tests (owner setup first);
  - the sandbox import of the generated workbook;
  - coverage of the 448 pending items (needs the bank CSV).
- **Next action:** the owner's decisions on the held rules and the sandbox setup. Then CS-642 and CS-643.

## 2026-12-01 — 7C sandbox commissioning (continued)

- **Branch:** `sprint/bookkeeping-7c`, after c28c032.
- **Rule analysis:**
  - Structure: the sheet is refused, with every problem listed by row, unless the header and each row have the exported shape (cells, keys, codes, isAndRule).
  - Priorities: a later, wider rule makes an earlier one redundant only when no rule between them can take its transactions; otherwise the finding is `overlap`.
  - Containment counts as certain only when it is exact and case-sensitive, because QuickBooks' case handling in "contains" is unconfirmed.
  - Rules with unknown condition codes, "any" matching or malformed direction are reported `notAnalyzed`. They are never used to call another rule redundant or shadowed.
  - Duplicate names are flagged.
  - Transfer rules are refused for generation until type code 7 is confirmed.
- **Private review corrected:** the merges and the removal of "West" are probable, not certain, pending a check against real bank descriptions.
- **Sandbox test rules:** `tools/qbo-rules/sandbox-test-rules.json` (synthetic). The run guide is `evidence/7C/SANDBOX-RUN.md`.
- **Tests:** `check:bookkeeping` 71, `tsc`.
- **Blocked on the owner:**
  - SANDBOX-RUN sections A (secrets, Intuit sandbox company, connect, connectors) and C/D (code rules, import, exports);
  - the sandbox worker can't be reached from this container, so the tests run through the claude.ai connectors.
- **Next action:** run section B when the connectors appear; decode file A; compare file B.

## 2026-12-02 — 7C sandbox commissioning: results

- **Branch:** `sprint/bookkeeping-7c` (see `git log`).
- **QuickBooks recategorization in the Intuit sandbox: passed.**
  - Passed: write, split preserved, bulk approval, stale refusal, concurrent executes, and an injected lost response settled by reconcile with no second write.
  - Not done in the browser: the resubmitted approval page. The synthetic tests cover it.
- **Rule codes confirmed** from sandbox test rules:
  - description 6, 8 and 13; amounts 2, 3 and 4 (signed); any/all; transfer 7=26; auto-confirm 8;
  - a bank-account limit isn't exported;
  - the live rules' code 1 displays as "Description", operator not yet stated.
- **Generated workbook:** imported into the sandbox and exported back byte-identical, in order, with auto-confirm off. **The import appended rather than replaced.**
- **Live company:** all 55 rules have auto-confirm on. A test import was started in the live company by mistake and stopped before Finish; all 55 rules are intact.
- **Tests:** `check:bookkeeping` 75, `tsc`.
- **Next action:**
  - the owner states the operator on the Home Depot rule, to settle code 1;
  - the owner decides on the held rules and on turning auto-confirm off;
  - a live rule-replacement plan (delete or edit, then import) for approval;
  - the sandbox can be torn down or kept.

## 2026-12-04: FINANCIAL-SAFETY.md (owner commit 20c80c2) implemented in sandbox

- **Server enforcement:** `portal/src/finPolicy.ts`.
  - The default-deny gateway is required by the ledger. It allows four calls: read a purchase, the fixed
    accounts query, preferences, and a purchase update.
  - `NEVER` names the payment, bank, credential and admin entities.
  - Writes fail closed on the lock date (`RECAT_LOCK_DATE`), the QuickBooks closing date and the emergency
    stop.
  - `redact()` applies to the audit and stored errors.
- **Other code changes:**
  - `recat.ts`: `changeAllowed()` exact-change check before each write; input validation; redacted audit
    and errors.
  - `recatDO.ts`: `gatedFor`, the `killSwitch` op and the KV flag `recat:writes-off`.
  - `fin.ts`: emergency stop and allow buttons on `/fin`.
  - `store.ts`: `RECAT_LOCK_DATE`.
  - `scripts/deploy-portal-sandbox.sh`: sandbox lock date 2026-09-30.
- **Tests:**
  - `npm run check:bookkeeping`: 186 pass, including the FINANCIAL-SAFETY negative block.
  - `npm run check:portal`: clean.
  - `check:portal5`: 46 pass. `check:expense-review`: 40 pass. Customer portal unchanged.
- **Sandbox:** worker redeployed (sandbox only). Negative tests in SANDBOX-RUN.md section E. The
  emergency stop is ON in the sandbox KV for the owner's final step.
- **Docs:** `evidence/7C/SECURITY-REVIEW.md` covers scopes, tool exposure per client, enforcement and
  residual risks R1–R7.
- **Not done:** no production deploy, no live permission change, no live write, no merge.
- **Next action:**
  1. Owner runs SANDBOX-RUN.md E, the last three steps.
  2. Claude records the result and clears the sandbox stop.
  3. Independent review of SECURITY-REVIEW.md and the implementation before any production deploy.
  4. Production then needs `RECAT_LOCK_DATE` set by the owner.


## 2026-12-08: 7C commissioning resumed at b25b68f

- **Emergency-stop sandbox test:** still open.
  - Proposal `EDkYM8DszA_xqQ` (sandbox) has not been approved yet. Only the owner can approve; that is by design.
  - The sandbox stop flag is still on.
  - The steps are in SANDBOX-RUN.md section E.
- **Security re-review:** SECURITY-REVIEW.md §6 confirms the safeguards and adds R8–R10. R8: production
  deploy metadata has no `RECAT` binding, so it fails closed.
- **Production commissioning:** `evidence/7C/PRODUCTION-CHECKLIST.md`, Gates 0 to 3, each needing owner
  approval. It covers:
  - `RECAT_LOCK_DATE`;
  - writes off;
  - the RECAT binding and migration, prepared but not applied;
  - rollback.
- **Bank rules:** `evidence/7C/BANK-RULES-CORRECTION.md`. It allows for verified append-only import,
  categories matched by name and bank-account limits missing from the file:
  - a sandbox rehearsal (S1 to S3);
  - limited rules edited in place;
  - automatic confirm off first;
  - replaced rules deleted before import;
  - verification by re-export;
  - rollback.
- **2026 backlog (CS-644):** `evidence/7C/BACKLOG-2026.md` and the offline coverage tool
  `tools/qbo-rules/coverage.ts`.
  - `sheetMatch` and `lineCoverage` in `src/model/qboRuleSheet.ts` answer yes, no or maybe in QuickBooks'
    rule order. Unconfirmed behavior is reported as uncertain.
  - The tool sets aside already-posted lines when given the posted purchases.
- **Tests:**
  - `npm run check:bookkeeping`: 192 pass (6 new coverage checks).
  - `npm run check:portal` and `npx tsc --noEmit -p .`: clean.
  - The tool was smoke-run on synthetic CSVs.
- **Not done:** no live writes, no live rule import, no permission change, no production deploy.
- **Next action:**
  1. The owner approves the sandbox proposal and finishes E. Claude records it and clears the stop.
  2. The owner sends the 2026 bank and card CSVs. Claude runs the coverage report privately.
  3. The owner runs rehearsal S1 to S3 and decides the 11 held rules.

## 2026-12-08: emergency-stop sandbox test (SANDBOX-RUN.md E)

- **Stop held an approved write.** The owner approved `EDkYM8DszA_xqQ`. With the stop on, execute
  answered "Nothing written: … emergency stop. Approved proposals wait", and the approval stayed at revision 2.
- **Allow pressed.** The owner pressed Allow on `/fin`. The next execute was **refused by the new change
  check**, and nothing was sent.
  - Cause: real QuickBooks records carry `"sparse": false`, and the check rejected the field's mere presence.
  - Fix: refuse only `sparse: true`. The fixtures now carry `sparse: false` and `domain`, plus a test that a
    sparse update is refused.
  - `check:bookkeeping`: 193 pass.
  - The sandbox worker was redeployed (sandbox only).
- **Re-run.** The new proposal `lPr2goJnPnuFjw` waits for the owner's approval. Execute then completes the
  allowed path.
- **Result:** `lPr2goJnPnuFjw` was approved by the owner and applied once (read back and verified). A second
  execute wrote nothing. SANDBOX-RUN.md E is complete, and the sandbox stop is cleared.
- **Next action:**
  1. Independent review (PRODUCTION-CHECKLIST.md Gate 0).
  2. The owner sends the 2026 bank and card CSVs for the backlog coverage report.
  3. The owner runs bank-rule rehearsal S1 to S3 and decides the 11 held rules.


## 2026-12-09: 2026 backlog cleared live (owner-approved, no repository code changes)

- **What happened:** the owner cleared the 2026 bank-feed backlog live through the QuickBooks connector, one
  approved batch at a time. That covered both card accounts and the checking account. Every write was approved
  in chat first and read back afterward. A few owner-approved bank rules were added or adjusted.
- **Vehicle financing:** recorded from the dealer contract (a new asset account, a purchase entry, and loan
  payments split between interest and principal). The old vehicle's disposal is left to the accountant.
- **Private records:** amounts, names and transaction ids are kept in the session's private scratchpad log, not
  in this repository.
- **Last safe commit:** c347781 (unchanged). Changed files: this note only. Tests: none run (no code change).
- **Next action:**
  1. The accountant reviews the open list: the 2025 card gaps, fixed-asset questions, the old vehicle's disposal
     and payroll recording.
  2. After the accountant confirms 2025 is final, the owner approves setting the closing date.
  3. Independent review (PRODUCTION-CHECKLIST.md Gate 0) is still pending.


## 2026-12-09: CS-654 desktop workspace audit and proposal (sprint/ui-workspace)

- **Base:** 82f92c4. **Last safe commit:** 409e85f (audit, proposal, plan, mockup).
- **Changed files:** docs/development/ui-workspace/ (UI-AUDIT.md, PROPOSED-WORKSPACE.md, IMPLEMENTATION-PLAN.md,
  mockups/, current/), CURRENT-SPRINT.md, BACKLOG.md, ISSUE-REGISTER.md, VERIFICATION.md, HANDOFF.md, this note.
  No application code changed.
- **Tests:** none of the suites (no code change). Evidence runs: Playwright captures of all 13 workspaces at
  1440×900 and 1280×800 against `npx vite --port 5199`, in-page bounds and timings, and the mockup rendered at
  1280×800 and 1440×900 (recorded in VERIFICATION.md).
- **Next action:** the owner reviews the layout and decisions D1–D5; independent review; then W0.


## 2026-12-09: CS-654 W0 (owner approved the layout and D1–D5)

- **Last safe commit:** 03f2fa3 (W0 code 06890a2, baseline 03f2fa3), plus this note.
- **Changed files:** src/ui/actions.ts (new), src/ui/workspacePrefs.ts (new), src/App.tsx, src/ui/Commands.tsx,
  scripts/check-workspace.ts (new), scripts/check-layout.ts (new), package.json, ui-workspace/layout-baseline.json,
  ui-workspace/function-inventory.json, PROPOSED-WORKSPACE.md, UI-AUDIT.md, ISSUE-REGISTER.md, VERIFICATION.md.
- **Tests:** `check:workspace` 38/0; `npm test` passed; `check:design` 72; `check:browser-design` 15/15 on rerun
  (one unexplained failure on the first run, not repeated; pre-W0 15/15); `check:layout` on the pre-W0 build against
  the W0 baseline 68/0, so no visual change.
- **Note:** `check:layout` takes about 15 minutes (five sizes plus the inventory).
- **Next action:** W1, the shell: rail, one-row header with breadcrumb and stage tabs, Shop and Business sub-tabs,
  every old workspace reachable within two clicks; `check:layout` and the inventory must pass.

## 2026-12-09: CS-654 W1, the application shell (owner accepted W0 at 9a9b517)

- **Last safe commit:** daac47b (W1 code), plus this docs commit.
- **Changed files:** src/ui/shell.ts, src/ui/Shell.tsx, src/ui/Menu.tsx (new); src/App.tsx, src/store.ts,
  src/styles.css, src/ui/actions.ts, src/ui/Commands.tsx, src/ui/Confirm.tsx, src/ui/Sidebar.tsx; scripts/nav.ts,
  scripts/browser-shell.ts (new); browser-design, browser-bankrules, browser-expenses, browser-saves, browser-2d,
  rehearsal, check-usability, check-workspace, check-layout; package.json (`check:shell`);
  ui-workspace/inventory-map.json, ui-workspace/w1/ screenshots; VERIFICATION.md, ISSUE-REGISTER.md, HANDOFF.md.
- **Tests:** `check:workspace` 38/0; `check:shell` 25/0 (three runs); `check:usability` 0 findings in 42 views;
  `check:browser-design` 15/15; `check:browser` 16/16; `check:browser-bankrules` 8/8; `check:browser-2d` 15/15;
  `rehearsal` passed; `npm test` passed; `check:design` 72; tsc clean. `check:layout` 68/0 against
  the W0 baseline. `check:browser-expenses` fails before and after W1 (pre-existing, open).
- **Next action:** W2, the design toolbar and status bar.

## 2026-12-10: CS-654 W2 and W3 (owner provisionally accepted W1 at fb620be)

- **Last safe commit:** 902a7b7 (W3 code; W2 at f35b4f9), plus this docs commit. Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes.
- **Changed files:**
  - W2: src/ui/DesignToolbar.tsx, designUi.ts, StatusBar.tsx, frame.ts (new); roomItems.ts (from AddToolbar.tsx); src/App.tsx, styles.css, ui/Menu.tsx, Sidebar.tsx, ViewTools.tsx, actions.ts, Shell.tsx, workspacePrefs.ts.
  - W3: src/ui/Panel.tsx (new); App.tsx, DesignToolbar.tsx, actions.ts, workspacePrefs.ts, styles.css.
  - Scripts: check-workspace, browser-shell, check-layout, nav.ts, check-render, browser-design, browser-2d, rehearsal.
  - Docs: ui-workspace/inventory-map.json, ui-workspace/w3/ screenshots, ui-workspace/IMPLEMENTATION-PLAN.md (W9 contract from M3-D.11), VERIFICATION.md, ISSUE-REGISTER.md (CS-654, new CS-655), HANDOFF.md.
- **Tests:** `check:workspace` 57/0; `check:shell` 68/0; `check:layout` 73/0 against the W0 baseline (unobstructed Design view at 1280×800 258,924 → 478,170 px²); `check:render` 37/37; `check:usability` 0 findings; `check:browser-design` 15/15; `check:browser-2d` 15/15; `check:browser` 16/16; `check:browser-present` 25/25; `check:browser-bankrules` 8/8; `rehearsal` passed; `check:browser-expenses` 9/9 (CS-655, previously failing); `npm test` passed; `check:design` 72; `check:drawings` 45; `check:costs` 43; `check:presentation` 62; tsc clean. Browser suites time out when several run at once; each figure above is from a run on its own.
- **Not verified:** real MacBook display, trackpad, GPU, iPad touch.
- **Next action:** independent review of W2–W3. W4 not started.

## 2026-12-10: CS-654 W4, one docked contextual inspector (owner accepted W2–W3 at 2e2f36c)

- **Last safe commit:** 282c49c (W4 code), plus the gate commit that records this entry. Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes.
- **Changed files:**
  - New: src/ui/DockedInspector.tsx, src/ui/InspectorSection.tsx; scripts/check-inspector.ts, scripts/names.ts; ui-workspace/editor-fields.json; ui-workspace/w4/ screenshots.
  - Changed: src/App.tsx, store.ts (edit() picks and reveals; `reveal`), styles.css, ui/Inspector.tsx (`bare`, CabinetActions), ui/fields.tsx (Section folds in the inspector; LengthInput Enter, CS-656), ui/actions.ts (Esc).
  - Deleted: src/ui/Editor.tsx, after field parity passed.
  - Scripts: check-workspace, browser-shell, check-layout, browser-design; package.json (`check:inspector`).
  - Docs: ui-workspace/inventory-map.json, ui-workspace/IMPLEMENTATION-PLAN.md (W4 as built; scan-to-design requirements; live estimate profiling in W8), VERIFICATION.md, ISSUE-REGISTER.md (CS-654; new CS-656, CS-657, CS-658), HANDOFF.md.
- **Tests:** `check:inspector` 145/0 (field parity, 50 items; negative control fails as it should); `check:shell` 85/0; `check:workspace` 64/0; `check:layout` 73/0; `check:usability` 0 findings; `check:browser-design` 15/15; `check:browser-2d` 15/15; `check:browser` 16/16; `check:browser-present` 25/25; `check:render` 37/37 (intermittent, 2 of 5 runs failed: CS-658); `check:browser-bankrules` 8/8 (intermittent on W3 and W4: CS-658); `rehearsal` passed; `check:browser-expenses` 9/9; `npm test` passed; `check:design` 72; `check:drawings` 45; `check:costs` 43; `check:presentation` 62; `check:failures` 22; `bench` ran; `verify-*.py` 0 failures; tsc clean. Each browser figure is from a run on its own.
- **Not verified:** real MacBook display, trackpad, GPU, iPad touch.
- **Next action:** independent review of W4. W5 (Outline and Library) not started.

## 2026-12-10: CS-654 W5, project outline, component library and context menu (owner provisionally accepted W4 at e342199)

- **Last safe commit:** the W5 gate commit that records this entry (code checkpoints d08f04d and 85e33db before it). Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes.
- **Changed files:**
  - New: src/model/outline.ts (pure tree: property › floor › room › walls/islands/components/scans), src/ui/Outline.tsx, src/ui/Library.tsx, src/ui/ContextMenu.tsx, src/ui/mine.ts; ui-workspace/w5/ screenshots.
  - Changed: src/App.tsx (context menu host; issue counts for the outline), src/ui/Sidebar.tsx (Outline | Library | Shop standards; old Library/My cabinets moved out), src/ui/actions.ts (context actions: show in inspector, duplicate, pick the wall, wall elevation, hide in view (H), show hidden, save to My cabinets, delete, frame; palette: show the outline/library), src/ui/workspacePrefs.ts (leftTab, outline, libWall), src/ui/DockedInspector.tsx (room settings folded under the empty inspector; opening details open), src/ui/InspectorSection.tsx, src/ui/fields.tsx, src/ui/RoomDetails.tsx, src/ui/Inspector.tsx, src/ui/Viewport.tsx, src/three/Scene.tsx (right-click; CabinetModel memoized), src/three/navigation.ts (`show`), src/styles.css.
  - Scripts: check-inspector (hash-pinned record, recorded items, representative edit/undo/redo), check-workspace, browser-shell, check-layout (unfold sections before recording), rehearsal and check-render (Library tab).
  - Docs: ui-workspace/IMPLEMENTATION-PLAN.md (W5 as built; hierarchy levels for scans, properties and floors), ui-workspace/inventory-map.json (Cabinets tab, Room tab, Add to), VERIFICATION.md, ISSUE-REGISTER.md (CS-654; CS-655 and CS-658 need reliable persistence verification before the consolidated release), HANDOFF.md.
- **Tests:** `check:inspector` 197/0 (negative control fails 12/2 naming the removed item); `check:shell` 114/0; `check:workspace` 81/0; `check:layout` 73/0; `check:usability` 0 findings; `check:browser-design` 15/15 (one earlier CS-658-type failure); `check:browser-2d` 15/15; `check:browser` 16/16; `check:browser-present` 25/25; `check:render` 37/37; `check:browser-bankrules` 8/8; `rehearsal` passed; `check:browser-expenses` 9/9; `npm test` passed; `check:design` 72; `check:drawings` 45; `check:costs` 43; `check:presentation` 62; `check:failures` 22; `bench` ran; `verify-*.py` 0 failures; tsc clean. Each browser figure is from a run on its own.
- **Not verified:** real MacBook display, trackpad, GPU, iPad touch; large-job timing on real hardware (W8).
- **Next action:** independent review of W5. W6 (other workspaces) not started.


## 2026-12-10: CS-654 W6, remaining workspaces (owner provisionally accepted W5 at 91c41af; W6–W8 assigned together)

- **Last safe commit:** the W6 verification commit that records this entry (code `9769df2` before it). Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes.
- **Changed files:** new src/ui/Orders.tsx; src/App.tsx (right panel is the inspector only; Shop › Orders), src/store.ts and src/ui/shell.ts (the `orders` stage), src/ui/actions.ts (Go to Orders), src/ui/DockedInspector.tsx (Orders / Cut list for this job), src/ui/Drawings.tsx, src/ui/Business.tsx, src/ui/Clients.tsx, src/ui/fields.tsx and src/ui/Release.tsx (named site-measurement inputs), src/styles.css; scripts browser-shell, check-layout, check-workspace, nav; docs IMPLEMENTATION-PLAN (W6 as built), inventory-map.json, VERIFICATION.md, ui-workspace/w6 screenshots; ui-workspace/W9-JOINT-PLAN.md (draft, finished at the end of W8).
- **Tests:** `check:shell` 123/0; `check:usability` 0 findings (45 views); `check:layout` 72/1 → the three retired names mapped (rerun on the W7 build); `check:browser-design` 15/15; `check:browser-2d` 15/15; `check:browser-present` 25/25; `check:inspector` 197/0; `npm test`, `check:design` 72, `check:drawings` 45, `check:costs` 43/0, `check:presentation` 62, `check:failures` 22, `check:workspace` 81/0; tsc clean.
- **Next action:** W7 (interface consistency), then W8, then the consolidated gate.

## 2026-12-10: CS-654 W7, interface consistency

- **Commits:** code `64990ec`, verification `28a4647`. Pushed to `sprint/ui-workspace`; not merged or deployed.
- **Changed files:** src/ui/actions.ts (keyboard shortcut sheet action, `keyText`, `shortcutSheet`), new src/ui/Shortcuts.tsx and src/ui/icons.ts, src/App.tsx (sheet; no shop shortcuts while presenting), Shell, ContextMenu, Commands, DesignToolbar; about 40 on-screen strings renamed to the shell's screen names (UI and model wording only, no figures); scripts check-workspace, browser-shell, check-render, review/renders.
- **Tests:** `check:shell` 131/0; `check:workspace` 88/0; `check:layout` 72/1 → `button:Rendering tab` mapped; `check:usability` 0; `check:browser-present` 25/25; `check:browser-2d` 15/15; `check:browser-design` 15/15; `check:render` 37/37; `rehearsal` passed; node suites passed; tsc clean.

## 2026-12-11: CS-654 W8, performance, persistence testing, hierarchy identity

- **Commits:** code `0585be5`; verification commit records this entry. Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes.
- **Changed files:** src/model/layout.ts (footprints reused), src/model/optimizer.ts (per-material sheet layouts reused, frozen), src/model/outline.ts (groups by ID; collision-free keys), src/store.ts and src/ui/SaveStatus.tsx ("Changed in another window"), src/ui/actions.ts (sheet wording); scripts persist.ts, new check-persistence.ts and check-performance.ts, browser-expenses, browser-bankrules, browser-design, browser-shell (served over http), check-workspace; package.json; docs ISSUE-REGISTER (CS-655, CS-658: harness, fixed), ui-workspace/IMPLEMENTATION-PLAN (W8 as built), VERIFICATION, ui-workspace/w8 (timings, screenshots).
- **Tests:** see VERIFICATION.md "CS-654 W8". `check:performance` 5/0 (4/5 before); `check:persistence` (20 rounds) 9/0; `check:workspace` 97/0; storage suites 9/9, 9/9, 15/15, 16/16; node suites and verify-*.py unchanged.
- **Not verified:** timings on the owner's hardware; Safari and iPad storage behaviour.
- **Next action:** consolidated regression gate and desktop release candidate notes; W9 joint plan for review.

## 2026-12-11: CS-654 consolidated regression gate and desktop release candidate

- **Last safe commit:** the commit that records this entry; it is the release candidate SHA. Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes.
- **Changed files:** scripts/check-render.ts (http, committed-write wait); docs VERIFICATION.md (gate), ISSUE-REGISTER.md (CS-654 status), ui-workspace/RELEASE-CANDIDATE.md (new), ui-workspace/W9-JOINT-PLAN.md (new, plan only), ui-workspace/IMPLEMENTATION-PLAN.md.
- **Tests:** every suite listed in VERIFICATION.md "CS-654 consolidated regression gate" passed; `check:render` failed once (harness race on file://), was converted and passed 37/37.
- **Next action:** independent review of W6–W8, the release candidate and the W9 joint plan. W9 is not to be implemented before that review. Merge and deployment need the owner's explicit approval.

## 2026-12-11: W9 stages 1–3 (CS-659), owner accepted W1–W8 at 3dd352a as the desktop release candidate and provisionally accepted the W9 plan

- **Baseline:** 3dd352a preserved as pushed branch `baseline/cs-654-desktop-rc1`; tag `cs-654-desktop-rc1` local only (tag push refused by the proxy, HTTP 403, not retried).
- **Last safe commit:** the W9 stage 3 commit that records this entry (stage 1 `1524d73`, stage 2 `1c5d619` before it). Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes; the flag is off by default.
- **Changed files (stage 3):** new src/ui/Consultation.tsx, src/ui/consult.ts, scripts/browser-exchange.ts; src/ui/Clients.tsx (section in the job), src/ui/actions.ts (room and ⌘K actions, flag-gated), src/ui/ContextMenu.tsx (room menus), src/ui/Outline.tsx (room right-click), src/styles.css, package.json (`check:browser-exchange`); docs ui-workspace/W9-JOINT-PLAN.md (owner decisions, runtime check), ui-workspace/IMPLEMENTATION-PLAN.md (W9 stages 1–3 as built), VERIFICATION.md, ISSUE-REGISTER.md (CS-659). Stages 1–2 files are listed in their commits.
- **Tests:** `check:exchange` 36/0; `check:browser-exchange` 25/0; `check:workspace` 97/0; `npm test` passed; `check:costs` 43/0; `check:design` 72; `check:presentation` 62; `check:shell` 131/0; `check:usability` 0 findings; `check:layout` 73/0; tsc clean.
- **Not verified:** Cabinet Studio Exchange on the Mac, real device returns, Safari folder picking.
- **Next action:** coordinated review of stages 1–3 with Codex (including the reported manifest-integrity finding). Do not start reference overlays, verified-measurement comparison or editable scan geometry before that review.

## 2026-12-11: W9 review fixes and stages 4–5 (CS-659); owner provisionally accepted stages 1–3 at 5aa9dac

- **Last safe commit:** the commit that records this entry (review fixes `0cff284`, stages 4–5 code `033bf87` before it). Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes; the exchange flag is off by default. Baseline branch `baseline/cs-654-desktop-rc1` still at 3dd352a.
- **Changed files:**
  - **Review fixes:** src/model/exchange.ts, src/exchange/port.ts, src/ui/Consultation.tsx, scripts/check-exchange.ts.
  - **Stages 4–5, vendored and fixtures:** vendor/mobile-exchange/scan-to-design/ (Codex `31594d1`, unchanged) and PROVENANCE.json; scripts/exchange/make-workspace.mjs (the "Scanned exchange" fixture).
  - **Stages 4–5, new source:** src/exchange/reference.ts, src/ui/useReference.ts, src/ui/SiteReference.tsx, src/three/ReferenceOverlay.tsx, src/three/referenceName.ts.
  - **Stages 4–5, changed source:** src/exchange/port.ts (generation), src/ui/consult.ts and src/ui/Consultation.tsx (opening a folder from Design), src/ui/DockedInspector.tsx (the section), src/App.tsx (badge), src/three/Scene.tsx, cleanRender.ts, photoRender.ts and exportModel.ts (overlay excluded), src/styles.css.
  - **Stages 4–5, checks:** scripts/check-exchange.ts (section 6), scripts/browser-exchange.ts (section 3).
  - **Docs:** IMPLEMENTATION-PLAN, W9-JOINT-PLAN (decision 4), ISSUE-REGISTER (CS-659), VERIFICATION.
- **Tests:** see VERIFICATION.md "CS-659 W9 review fixes and stages 4–5": `check:exchange` 87/0; `check:browser-exchange` 48/0; `check:shell` 131/0; `check:layout` 73/0; `check:usability` 0; `check:presentation` 62; `check:render` 37/37; `check:workspace` 97/0; `npm test`; `check:costs` 43/0; `check:design` 72; tsc clean.
- **Not verified:** real device scans and returns, the Mac exchange app, Safari.
- **Next action:** coordinated review of stages 4–5 with Codex. Do not build scan-to-design apply (stage 6) before revision-based conflict protection (decision 5) is designed and accepted.

## 2026-12-11: W9 stage 6 (CS-659): revision-based conflict protection, then scan-to-design; owner provisionally accepted stages 4–5 at 606dc0e

- **Last safe commit:** the commit that records this entry (code `db3d9a1`, as-built notes after it). Pushed to `sprint/ui-workspace`; not merged or deployed. No financial changes; the exchange flag is off by default; no live synchronisation.
- **Changed files:**
  - **New:** src/model/saveGuard.ts, src/exchange/roomState.ts, src/exchange/apply.ts, src/ui/ScanApply.tsx, vendor/mobile-exchange/scan-to-design/room-application.d.mts.
  - **Changed source:** src/store.ts (stale-window guard, keep/take actions), src/ui/SaveStatus.tsx (the choice), src/model/exchange.ts (ScanApplication provenance; unbinding keeps the history), src/exchange/reference.ts (bare location for Codex's field reader; ISSUE_TEXT exported), src/ui/SiteReference.tsx (update and new-room entry points), src/ui/consult.ts (lazy apply modules), src/styles.css.
  - **Checks and fixture:** scripts/exchange/make-workspace.mjs ("Scan-to-design exchange"), scripts/check-exchange.ts (section 7), scripts/check-persistence.ts, scripts/browser-exchange.ts (section 4; stage 5 assertions updated).
  - **Docs:** IMPLEMENTATION-PLAN (stage 6 as built), W9-JOINT-PLAN (decision 5), ISSUE-REGISTER (CS-659), VERIFICATION.
- **Tests:** targeted: `check:exchange` 130/0, `check:persistence` 19/19, `check:browser-exchange` 70/0. The consolidated W9 gate passed throughout: see VERIFICATION.md "CS-659 W9 stage 6".
- **Found and fixed while testing:**
  - the Design panel passed the bound place, with its names, as Codex's location, so no field readings matched. This also affected stage 5's raw-readings fallback;
  - the preview was keyed on an object rebuilt every render, so it silently followed the live job and could never be stale.
- **Not verified:** device captures, the Mac exchange app, Safari, cross-device editing.
- **Next action:** independent review of stage 6. Not to be started without the owner's decision: scanned openings on existing rooms, non-rectangular rooms, any sync adapter, merge or deployment.

## 2026-12-11: CS-660 consolidation readiness; owner provisionally accepted W9 stage 6 at 15c9a06

- **Last safe commit:** the commit that records this entry, on `sprint/ui-workspace` (after `3427eb6`, `4c0e4ca`). Recoverable W9 baseline: branch `baseline/cs-659-w9-stage6` at `15c9a06` (the annotated tag push was cut off by the remote and not retried; the branch is the checkpoint). Not merged or deployed; no financial changes; no live data.
- **Changed files:**
  - **New:** src/model/saveRegister.ts, src/model/openingProvenance.ts, scripts/e2e-fictional.ts, docs/development/CONSOLIDATION-PLAN.md, docs/development/evidence/e2e-fictional-summary.json.
  - **Changed source:** src/model/saveGuard.ts (tokens, register interface); src/store.ts (queued async saves through the register, marker key, pagehide flush, `savesSettled`); src/ui/SaveStatus.tsx (`data-saving`); src/model/types.ts and src/model/exchange.ts (opening provenance, application standing and assumed fields, `bindRoom` keeps the history); src/exchange/apply.ts; src/ui/Meeting.tsx, RoomDetails.tsx and DockedInspector.tsx (`patchOpening`, provenance note); package.json (`check:e2e`).
  - **Checks:** scripts/check-exchange.ts (one-source check, section 8), scripts/check-persistence.ts (4b, simultaneous), scripts/browser-exchange.ts; save-settled waits in browser-shell, browser-design, browser-saves, check-inspector and check-render.
  - **Docs:** CONSOLIDATION-PLAN, ISSUE-REGISTER (CS-660), VERIFICATION, this entry.
- **Tests:** targeted: `check:exchange` 155/0, `check:persistence` 21/21, `check:browser-exchange` 72/0, `check:e2e` 15/0. Benchmarks 0 failures, identical to rc1 once IDs are masked. Trial merge with `31594d1` was clean. The consolidated gate passed except one check-timing failure in `check:browser`; after the fix it was rerun 16/16 twice. See VERIFICATION.md "CS-660 consolidation readiness".
- **Not verified:** devices, the Mac exchange app, Safari, cross-device writes, real merges, `check-clock-commissioning.mjs`.
- **Next action:** owner and Codex review of CONSOLIDATION-PLAN.md (the questions in its Codex handoff). Then integration step S1 only on the owner's approval. No merge, deployment or live synchronisation without approval.


## CS-660 · Isolated W9 source consolidation · December 11, 2026

- Compared the reviewed desktop and mobile checkpoints, moved W9 imports and declarations to the authoritative shared directory, and fixed the Mac-only case-insensitive shell import collision. The native apps and portal files stayed outside the change.
- Shared Node tests, desktop exchange, fictional end to end and benchmark totals passed. Browser availability, transactional persistence and a real-device workflow remain gates. See the [integration handoff](W9-INTEGRATION-HANDOFF.md) for baseline, tests and next steps.

- Build 5 physical checkpoint: verified issue delivery to both devices. The owner reported saving and seeing individual scans. The workflow paused before a confirmed iPad intake or desktop return. Keep the saved captures and streamline the next session.

## 2026-12-12 · CS-660 controlled consolidation on `integration/w9` (Claude)

- **Base:** origin `integration/w9` at `9727ce2` (Codex; docs only on top of `b21457a`). This includes Codex's `6a10db0`, which made `mobile-exchange/` the single source with its types, provenance and tests. Claude's duplicate import was dropped in favour of Codex's.
- **Commits:**
  - `b7a3816`: saves without loss in every browser mode.
  - `48224e5`: manufacturing, revision and cache checks.
  - `e7f2c49`: conditional give-back and unconfirmed copy per window.
  - `47126e3`: portal review, reply to Codex, plan and register.
  - Plus this evidence commit.
- **Changed files:**
  - Code: `src/store.ts`, `src/model/saveRegister.ts`, `src/model/saveGuard.ts`, `src/model/saveLock.ts` (new), `src/model/release.ts`.
  - Tests: `scripts/check-exchange.ts`, `scripts/check-persistence.ts`.
  - Docs: `docs/development/integration/{PORTAL-WORKER-REVIEW.md, portal-combined-worker.patch, CODEX-HANDOFF-W9-INTEGRATION.md}`, CONSOLIDATION-PLAN, ISSUE-REGISTER, VERIFICATION, and this file.
- **Tests:**
  - `check:exchange` 179/0 and `check:persistence` 34/34.
  - The full gate passed, apart from `check:layout`, which hangs in this container: it also hangs at `a849fb4`, so it is environmental.
  - Benchmarks have 0 failures and are identical to rc1 across 153 files.
  - Exact counts are in VERIFICATION.md under "Persistence, release and gate on `integration/w9`".
- **Not done:**
  - No merge to main, deployment, app publication, live synchronization or financial change.
  - The combined portal patch was trial-run but has not been applied.
- **Next:**
  - Independent review of `integration/w9`.
  - Codex confirms the kiosk test fix and runs physical commissioning (Safari, Mac exchange, devices).
  - Rerun `check:layout` on another host.
  - Applying the combined portal worker (S3) needs owner approval.

## 2026-12-12 — CS-660 desktop release candidate 2 (`release/desktop-rc2`)

- **Base:** `e48a857` (`integration/w9`, provisionally accepted). Checkpoint `9253ed6`, then the evidence commit that adds this entry. The last safe commit is the branch head as pushed.
- **Done:**
  - Saves fail closed when neither IndexedDB nor Web Locks is available. Each change is kept as a per-window draft and recovered at startup.
  - Every save boundary was tested with an interruption.
  - Fixed: the first save interrupted after its register claim left no local copy.
  - Layout verification completed (a test locator fix).
  - Compatibility checks both ways against `main` and rc1.
  - The exchange stays off by default, with a commissioning note on its label.
  - Owner session for the finance pages, replacing the embedded key.
  - Portal migration and rollback rehearsal on fictional data.
  - Release, installation and rollback procedure in `docs/development/release/DESKTOP-RC2.md`.
  - Codex handoff for Safari and MacBook.
- **Changed files:**
  - App: `src/store.ts`, `src/model/{saveGuard,saveLock,saveRegister}.ts`, `src/ui/{SaveStatus,ScanApply,Shell}.tsx`.
  - Portal: `portal/src/{fin,worker,ownerSession}.ts`.
  - Tests and scripts: `scripts/{check-exchange,check-persistence,check-layout,check-owner-session}.ts`, `scripts/compat/*`, `scripts/rehearse-portal-migration.mjs`, `package.json`.
  - Docs: `docs/development/release/DESKTOP-RC2.md`, `docs/development/integration/{CODEX-HANDOFF-RC2.md, PORTAL-WORKER-REVIEW.md, portal-combined-worker.patch, portal-combined-deploy-meta.json}`, VERIFICATION, ISSUE-REGISTER, and this file.
- **Tests:**
  - Browser: `check:layout` 73/0, `check:persistence` 43/43, `check:browser-exchange` 72/0.
  - Node and unit: `check:exchange` 188/0, `check:compat` 6/6, `check:owner-session` 31/31, rehearsal 12/12, `check:e2e` 15/0, `npm test` exit 0, `tsc` clean.
  - Portal: `check:portal` clean, bookkeeping 193, expense-review 40, clock 92, release 41.
  - Benchmarks: 0 failures, identical to rc1 across 153 files.
  - Details are in VERIFICATION.md under "Desktop release candidate 2".
- **Not done:** no merge to main, deployment, app publication, live synchronization or financial change. Nothing was tested on Safari or Mac hardware.
- **Next:**
  - Independent review.
  - Codex runs the Safari and MacBook checks and confirms the kiosk fix.
  - Owner decides on Stage A, a separate private trial artifact.

## 2026-12-12 — Stage A preparation (`release/desktop-stage-a`)

- **Base:** RC2 `ef612d1`, provisionally accepted by the owner. It is preserved as `checkpoint/desktop-rc2-accepted`, and `release/desktop-rc2` is unchanged. The `desktop-rc2` tag is local only, because the git proxy refuses tag pushes. The last safe commit is this branch's head as pushed.
- **Done:**
  - Stage A automation in `scripts/stage-a/`:
    - `run.sh compare`: compares real projects between production and this build, and labels the approved CS-637(B) differences;
    - `run.sh backup`: archive, manifest and hash re-check;
    - `run.sh verify`: runs only the suites affected since the accepted checkpoint, then builds and smoke-tests;
    - `run.sh smoke` / `smoke.ts`: opens the exact built file empty and with each project.
  - Real data must stay outside the checkout; the script refuses a directory inside it.
  - Ran privately on the 19 job designs in Dropbox (read only):
    - 16 identical between production and RC2;
    - 3 differ only by CS-637(B);
    - backup archive verified;
    - smoke check passed on all 19.
  - Stage A approval package: `docs/development/release/STAGE-A.md`.
  - Codex handoff for Safari, MacBook and the artifact frame: `docs/development/integration/CODEX-HANDOFF-STAGE-A.md`.
  - Kept candidate file: SHA-256 `072f048a…aa26f`. The build embeds its minute, so a rebuild differs; publish the kept file.
- **Private work, not in the repository:** a client's Chief Architect plan was recovered by read-only analysis into an editable design. It is saved as that job's design in Dropbox, with the previous empty design kept beside it. The report, provenance and comparison outputs stay in the session's private scratch space.
- **Changed files:** `scripts/stage-a/{run.sh,smoke.ts}`, `docs/development/release/STAGE-A.md`, `docs/development/integration/CODEX-HANDOFF-STAGE-A.md`, `docs/development/VERIFICATION.md`, this file.
- **Tests:**
  - `run.sh verify`: no application change since `ef612d1`, so the accepted suites were not repeated, by instruction.
  - `run.sh compare`: 19 projects, 0 unexplained.
  - `run.sh backup`: hashes match.
  - `run.sh smoke`: 20/20.
- **Not done:** no publication, no artifact replacement, no merge, no deployment, no financial change.
- **Next:**
  - Owner approval to publish the kept file as a new private artifact (Stage A).
  - Codex runs the Safari, MacBook and artifact-frame checks on it.

## 2026-12-12 — Stage A published; Stage B requirements; CS-637(B) affected jobs preserved

- **Base:** `release/desktop-stage-a` (`dea7a83`, accepted). The application is unchanged at `ef612d1`. The last safe commit is this branch's head as pushed.
- **Done:**
  - **Stage A:** the retained candidate (SHA-256 `072f048a…aa26f`) is published as a new private artifact, version `1797111037-d947`.
    - Grants: its own database, downloads, Dropbox read-only, Gemini; no CJC Portal.
    - The production artifact was untouched; it was only read, to capture its page file for rollback.
  - **CS-637(B):** the affected designs were identified privately: two jobs, three files, one an older copy.
    - Setting the project's Top rail lap to 1/16" makes RC2 identical to production for every part (verified).
    - The production cut list of the job in fabrication is preserved in its Dropbox folder, as a new file; nothing was overwritten.
  - **Stage B requirements:** `docs/development/release/STAGE-B.md` (backups, CS-637(B) handling, update, checks, rollback). Captured production file: version `1795830276-4571`, SHA-256 `c02a90d9…e3a0`, built at 4037a47 (source identical to `main` 1f2f6b1).
  - **Chief recovery reuse check:** the generic scan finds every placed cabinet in the recovered plan with no tuning, and reads a second X15 plan's framing identically. That plan holds no placed cabinets. Private report only.
  - The Codex handoff was updated for the published trial.
- **Changed files:** `docs/development/release/{STAGE-A,STAGE-B}.md`, `docs/development/integration/CODEX-HANDOFF-STAGE-A.md`, VERIFICATION, this file.
- **Tests (revised policy):**
  - no suites rerun, because the application is unchanged;
  - `run.sh compare` on the three affected files with Top rail lap 1/16": 3/3 identical to production.
- **Not done:**
  - Stage B (needs Codex's results and owner approval);
  - no merge, deployment, portal change or financial change.
- **Next:**
  - Codex runs the Safari, MacBook, iPad and artifact-frame checks.
  - Owner trial use.
  - Owner approval of Stage B.

## 2026-12-12 — integration, consolidation and browser parity review; top rail lap drawing

- **Branch:** `release/desktop-stage-a`. Base `9453bd1`. Nothing merged, deployed or published.
- **Done:**
  - **Top rail lap section (owner concern):** the cabinet section now dimensions the top rail's bottom edge and names the lap, for example "6" rail laps the top 1/2"". Before, the chain stopped at the case top's underside. The fix is in `sideSection`, `src/drawings/views.ts`. Drawings only; parts, cut list and prices are unchanged.
  - **Consolidation plan:** `CONSOLIDATION-PLAN.md` §11 records:
    - branch containment and the authoritative line;
    - why the live browser app lacks the new interface: it runs 4037a47, from 2026-11-28; the release is the same single build, with no desktop-only gating;
    - Codex's `180eb41` Mac results;
    - the remaining sequence.
  - CS-637 register entry updated.
- **Changed files:** `src/drawings/views.ts`, `scripts/check-drawings.ts`, `docs/development/{CONSOLIDATION-PLAN,ISSUE-REGISTER,PROGRESS,VERIFICATION}.md`.
- **Tests (targeted, per the revised policy):**
  - `check:drawings` 47/47 (2 new);
  - `check:shop-drawing` 33/33;
  - `check:construction` 56/56;
  - `tsc --noEmit` clean.
- **Not done:**
  - a new trial candidate with this fix;
  - the real-frame Safari and iPad Home Screen check;
  - Stage B, S5 and the portal (all need approval).
- **Next:** the owner reviews the corrected section; build a new trial candidate if wanted; the real-frame storage check; then Stage B approval.

## 2026-12-12 — consolidation, browser parity, release architecture (owner's full assignment)

- **Branch:** `release/desktop-stage-a`. Nothing merged, deployed or published; no real project or financial record changed.
- **Commits:**
  - build manifest and release process;
  - the section's lap wording now references the top's underside;
  - the `run.sh verify` fix;
  - documentation.
- **Findings:**
  - **Live browser app:** it runs the 2026-11-28 build (4037a47). The new workspace interface was never published to it. Browser and desktop share one build and one core: no flags, no service worker, no gating (CS-661).
  - **CS-637:** the owner's clarified rule is assigned to Codex. Claude's read-only probe: extended rails comply; normal rails under 1-1/4" give less than 1/2"; the lap setting accepts values under 1/2". Questions are in `integration/CODEX-HANDOFF-CONSOLIDATION.md`.
- **Changed files:**
  - `vite.config.ts`, `src/buildInfo.ts` (new), `src/App.tsx`, `src/ui/{Shell,Menu}.tsx`, `src/styles.css`, `src/drawings/views.ts`;
  - `scripts/check-drawings.ts`, `scripts/stage-a/run.sh`;
  - docs: CONSOLIDATION-PLAN §11, ISSUE-REGISTER (CS-637 updates 3–4, CS-661), `release/RELEASE-PROCESS.md`, `integration/CODEX-HANDOFF-CONSOLIDATION.md`, VERIFICATION.
- **Tests:**
  - `npm test`: all model checks passed;
  - `check:workspace` 97/0;
  - `check:drawings` 47/0;
  - `check:shop-drawing` 33/0;
  - `check:construction` 56/0;
  - `check:compat`: 6/6 OK both ways against `main` and rc1;
  - `tsc --noEmit` clean;
  - `run.sh compare` on the 19 private designs: 16 identical, 3 CS-637B only, 0 unexplained;
  - browser screenshots of production and the candidate at 3 sizes;
  - `check:layout` 73/0. It takes about 15 minutes on this host; a first attempt hit a 15-minute limit with no failed assertion.
- **Next:**
  1. Codex verifies CS-637 and reviews the section change.
  2. Build a clean `CS_CHANNEL=candidate` build and publish it to the Stage A trial (approval).
  3. Real-frame Safari and iPad storage check.
  4. Stage B (approval).
  5. Fast-forward `main` (approval).
## 2026-12-13 · CS-637 construction and browser review

Verified the exact physical reveal, corrected extended corner hidden lengths and per-side top machining classification, and added release checks and model-derived sections. Confirmed the old production artifact is separate from the redesigned RC2 trial. The previously documented low-lap historical reproduction setting is not a valid new fabrication release. See [review and handoff](integration/CS-637-INDEPENDENT-REVIEW.md).

## 2026-12-13 — RC3 candidate (CS-637 integrated)

- **Branch:** `release/desktop-stage-a`. Codex's `review/cs-637-construction` (1580dc5, f997faf) merged as ee27301. Codex's construction files were taken unchanged. Claude's earlier section annotation was removed at the merge, so `views.ts` and `check-drawings.ts` equal Codex's branch: one implementation, no duplicate dimension.
- **Candidate commit:** `4a0bf91c7edbd61575cb793217c8cf50a1282356`. Later commits change only docs and test scripts. Build line: "Release candidate · 4a0bf91 · built 2026-12-13 11:24 UTC", `dirty: false`.
- **Pair** (`scripts/stage-a/run.sh pair`, private): candidate file `653a668b…f061`, production file `8c1df8d4…6519`. They differ only in channel and build time, and both pass smoke.
- **Stage A trial:** the private trial artifact now serves the candidate file (version `1797161130-a151`). Read-back: the file sits verbatim inside the host wrapper, its hash matches and the manifest reads `candidate`/`4a0bf91`. Production is untouched (`1795830276-4571`).
- **Changed files:**
  - `scripts/stage-a/run.sh`: `pair` and `bash "$0" smoke`;
  - `scripts/check-business.ts`: the `/fin` tests sign in through the RC2 owner session. The test was out of date since RC2; portal code is unchanged;
  - docs: STAGE-B (rewritten), STAGE-A (RC3 table), RELEASE-PROCESS, CONSOLIDATION-PLAN §11, ISSUE-REGISTER, CODEX-HANDOFF-CONSOLIDATION, VERIFICATION.
- **Tests:** see VERIFICATION "RC3 integrated verification". All automated suites pass on the exact candidate file. Two interface records (inspector rename map, layout inventory map) were updated for the CS-637 relabel; no app change.
- **Next:**
  1. Codex verifies the exact RC3 in the real artifact frame, including a full Safari quit and relaunch.
  2. iPad Home Screen check on the shop's iPad.
  3. The owner confirms the fabrication state of the three affected designs.
  4. Stage B approval.
- **2026-12-13, owner:** the in-fabrication affected job is fully fabricated and partly installed, so its issued outputs stand. The other affected job was not sold. That Stage B blocker is cleared (`release/STAGE-B.md`).

## 2026-12-13 — Independent RC3 verification and standalone assessment

- [RC3 verification](integration/CODEX-RC3-RELEASE-VERIFICATION.md) recorded a blocking loss of a fictional save after restarting Safari in the real trial. Cutover waits for a verified durable save path, an iPad Home Screen check and owner approval. Mac backup tooling now restores five fictional projects byte-for-byte.
- [Independent application assessment](architecture/INDEPENDENT-APPLICATION-ASSESSMENT.md) covers the host dependencies, proposed shared architecture, data ownership, owner-controlled updates and staged implementation. The architecture work is separate from the browser cutover.

## 2026-12-13 — RC3 save-loss follow-up

Claude received the exact-frame restart evidence in the active release session. The review branch corrects the misleading draft status and provides an exportable project copy. Private trial persistence and the iPad Home Screen test remain Stage B gates. See the [coordination and verification record](integration/CODEX-RC3-SAFARI-SAVE-HANDOFF.md).

## 2026-12-13 — RC3 Safari save fix (CS-662)

- **Mechanism:** inside the artifact the app runs as a cross-site frame. Safari keeps that frame's localStorage and IndexedDB only for the browsing session, which is where the open design was kept. Shop data was safe in the artifact database. Details: `integration/CLAUDE-RC3-SAFARI-SAVE-FIX.md`.
- **Fix:** the open design is also saved to the artifact's database, as hash-verified pieces written under a lease (`dd7bf46`). The status reads Saved only once that copy holds the change.
- **Codex native Safari 27.0 on `4fdb2b7` / `1797174513-bf6e`:** pass (`2cc570c`). Safari hid `alert()`/`confirm()`, so `f08b2f6` replaces them with an in-page Storage check dialog and inline confirmations.
- **Last safe commit:** `367e578` (the candidate), on `release/desktop-stage-a`. Later commits are docs only.
  - Pair: candidate `3f58cbaa…b77a`, production `0fc90b8c…45fa`.
  - Private trial version `1797178692-c5fa`, read back verbatim. Production untouched.
- **Changed files:**
  - new: `src/model/artifactCopy.ts`, `src/artifactSave.ts`, `scripts/check-artifact-copy.ts`, `scripts/browser-artifact-save.ts`;
  - changed: `src/store.ts`, `src/main.tsx`, `src/ui/SaveStatus.tsx`, `src/ui/Shell.tsx`, `scripts/check-persistence.ts`, `scripts/browser-exchange.ts`, `package.json`;
  - Codex's `ProjectDialog.tsx` and storage probe, merged unchanged;
  - docs: STAGE-A, STAGE-B, ISSUE-REGISTER, VERIFICATION, the integration docs.
- **Tests:** see VERIFICATION "RC3 Safari save fix gate (`367e578`)".
- **Next:**
  1. Codex re-runs the Storage check on `1797178692-c5fa`.
  2. The owner checks the iPad from the Home Screen on the same frame.
  3. Stage B, with the cutover file = the `367e578` production file, only on owner approval.
- **Owner, 2026-12-13:** the not-sold job's unsigned portal proposal was closed: its portal page and link were removed. The print copies and design remain in its Dropbox folder. Codex's re-check had not been posted yet (latest on `review/rc3-independence`: `2cc570c`).

## 2026-12-14 — Host requirement found on the owner's phone

- In the Claude iOS app, the production Cabinet Studio artifact shows the host's own screen: "This browser isn't supported. Update to iOS 26.2 or later to open this artifact." It first showed as a black screen.
- This is claude.ai's artifact viewer, not Cabinet Studio, so it applies to every build, RC3 included, and nothing in the app can work around it.
- Devices that are fine: the shop iPad (iPadOS 26.6) and computers.
- Next: the owner chooses whether to update the phone. A Cabinet Studio copy hosted outside claude.ai is possible, but it is a hosting and deployment decision that needs approval, and it would lack the artifact database.

## 2026-12-14 — Toe kick skin as one piece across a run (owner request)

- **Branch `feature/toe-kick-skin-run` (`887f6de`), off the release branch.** Not in the RC3 candidate, so Codex's pending re-check and the trial stay valid.
  - Touching floor cabinets on an ordinary toe kick (same wall, depth, wall inset and kick) now cut their skin as long pieces for the whole run. Each piece is under 96", with the joints kept off the case joints, and the first case carries them, the way the separate base already did.
  - Each case keeps its own uncut skin for drawings and 3D, plus its own nailer.
  - The joint rule is now shared with the separate base (`runJoints`).
- **Tests:** `npm test` (new "skin run" checks) passed; `check:drawings` 45, `check:shop-drawing` 33, `check:construction` 56/0, `check:costs` 43/0, `check:release` 41/0, `check:compat` OK, tsc clean.
- **Weisberg:** separate toe kick base for B1–B5 prepared in a private copy and verified against the cutlist. Not saved: the Dropbox connector here can't replace an existing file. The owner can switch it on in the inspector instead.
- **Noticed, not changed:** cases on a separate toe kick base get no toe kick return on an exposed end. Weisberg's run is wall to wall, so it isn't affected.
- **Next:** merge the branch after RC3 cutover (or into RC3 with a re-gate, if the owner prefers).

## 2026-12-19 — bookcase fillets (branch `feature/bookcase-fillets`, off `release/desktop-stage-a` 73e5a1f)

Owner-approved bookcase layout for the next job: cases set 1/4" apart and about 1/2" off each wall, 1/2" × 1-1/2"
moulded fillets over the gaps, scribed wall fillets, a moulded sub-crown run wall to wall, backs 2" above the case.

- `src/model/types.ts`: `installGap`, `backAbove`; `seamCover` gains `profile`, `wallLeft`/`wallRight`, `wallStock`.
- `src/model/layout.ts`: `adjoins()` (touching, or apart by the left case's install gap) for the top, base, kick
  and sub-crown runs and `beside`; `wallGapOf()`; ends facing across an install gap, or closed by a wall fillet,
  are not exposed; `subRun.wallGap`.
- `src/model/parts.ts`: seam batten centred on the gap with its profile; 'Wall fillet' part (milled wide, scribed);
  sub-crown out to the walls with a moulded bottom edge; back lengthened by `backAbove`.
- `src/drawings/notes.ts`: sheet notes for the above.
- `scripts/check-model.ts`: 11 fillet tests on the fictional sample project.
- Branch `feature/solid-stock`: seam battens are show parts (one new test, 51 total).
- Pricing unchanged: no labour line was added for wall fillets (they show in parts and materials only).

Tests run: `npm test` (all pass), `check:drawings` 45, `check:shop-drawing` 33, `check:construction` 56,
`check:costs` 43, `check:release` 41, `check:compat` OK, `check:solid-stock` 51 (on its branch).
Last safe commits: `feature/bookcase-fillets` (this entry), `feature/solid-stock` 9c2d759.
Private outputs (drawings and stock plan for the next job) stay outside the repository.

Next: owner review of the private drawings; then Codex verification of CS-663 and of this branch before any merge.

## 2026-12-22 — bookcase fillets: elevation drawing

- `src/drawings/views.ts`: wall elevations draw a quirk line inside each moulded edge of seam fillets (both
  edges) and wall fillets (inside edge), and along the moulded bottom edge of the sub-crown.
- `scripts/check-drawings.ts`: one test (fictional sample project). 46 drawing checks pass; `npm test` and
  `check:shop-drawing` pass.
- Pricing unchanged (the next job's proposal is accepted). Bench legs stay two layers of 1-1/4.
- Owner is ready to buy solid stock: a Codex verification prompt for the stock list was handed to the owner
  (kept outside the repository with the private job file).

Last safe commit: this entry on `feature/bookcase-fillets`. Next: Codex verifies the stock list (CS-663) and this
branch; the owner picks the bench tenon fix (mitred ends or 5/8" tenons).

## 2026-12-22 — apron tenon length (bench check)

- `src/model/furniture.ts`: `tenonLength` on tables and benches (default 1"), a shop choice: `tableEstimate`
  prices the piece as if it were unset, so it never changes a price.
- `src/model/tableParts.ts`, `src/model/joinery.ts`: aprons lengthen by 2 × the tenon length; the joint and the
  "tenons meet" check use it. The check's suggested length now rounds down (it suggested 5/8", which its own
  rule still flags because the mortises are cut 1/16" deeper; 9/16" clears).
- `src/ui/FurnitureBuilder.tsx`: "Apron tenon length" field beside the apron arch.
- `scripts/check-furniture.ts`: 5 tests (fictional bench). check:furniture 46, check:engineering 35,
  check:pricing-version 41, `npm test`, check:compat all pass.

Next: owner confirms 9/16" bench tenons (chose 5/8" before the mortise overlap was found); Codex verifies the stock list.

## 2026-12-22 — Festool Domino loose tenons

- `src/model/joinery.ts`: `dominoFor(railThick, roomInLeg)` sizes a Festool Domino (DF 500) for a rail: thickness
  about a third of the rail, the deepest DF 500 depth setting that stays 1/32" clear of the other apron's mortise
  (or leaves a 1/4" wall), the rest in the rail end. Loose-tenon joints name the Domino, the depths and the count
  (two stacked where they fit), and list the Dominos as hardware. Warns when there is no room.
- `src/model/tableParts.ts`: rails joined by loose tenons, dowels or screws butt the legs (no tenon allowance).
- `src/model/furniture.ts`: the estimate prices the lumber as drawn at sale (1" tenons), so the joinery
  choice never changes a price.
- `src/drawings/furnitureEng.ts`: the rail-into-leg detail draws the Domino at its depths.
- `scripts/check-furniture.ts`: 12 Domino tests (fictional bench). check:furniture 58, engineering 35,
  pricing-version 41, drawings 46, costs 43, construction 56, shop-drawing 33, `npm test`, compat pass.

Next: Codex verifies the stock list and the Domino joinery; owner confirms the Domino sizes.

## 2026-12-22 — table corner blocks

- `cornerBlocks` on tables and benches (also drawn with pocket-screwed aprons): four 1-1/8" blocks across the
  inside corners, mitred onto the aprons, 2" past the leg, 1/8" below the apron tops; screwed to both aprons and a
  5/16" hanger bolt into each leg. `cornerBlock()` in `src/model/tableParts.ts`, the joint and hardware in
  `src/model/joinery.ts`, a builder checkbox. The estimate prices the piece without them (shop choice).
- `scripts/check-furniture.ts`: 7 tests. check:furniture 65; engineering, pricing-version, drawings, costs,
  construction, shop-drawing, `npm test`, compat pass.

## 2026-12-22 — independent stock audit corrections (bench joints)

- `src/model/joinery.ts`, `src/model/tableParts.ts`: traditional H stretcher: the centre stretcher goes into the
  end stretchers with a stub tenon that leaves 3/8" behind its mortise (9/16" tenon, 5/8" mortise in a 1" end
  stretcher), not "into the legs" with a 1-1/16" mortise its host can't hold. Domino joints give the Domino
  centres, the cutter depths, the clearance between the two aprons' mortises in the leg, what's left of the host
  and of the rail.
- `src/drawings/furnitureEng.ts`: Domino mode draws both aprons in the leg and the centre stretcher into an end
  stretcher, at the cutter depths.
- `scripts/check-furniture.ts`: 72. engineering 35, pricing-version 41, drawings 46, costs 43, construction 56,
  shop-drawing 33, `npm test`, compat pass.
- Solid-stock branch (separate commit): exact glue-up strip widths (verified), shop-made button blanks, clear
  width and continuous length per board; check:solid-stock 57.

## 2026-12-22 — audit round 3: Domino drawings dimensioned, bolt clearance

- `src/model/joinery.ts`: `boltClearance()` (plan distance from a corner block's hanger bolt, on the leg diagonal,
  to the nearest apron mortise); stated in the corner-block joint, warned under 1/16".
- `src/drawings/furnitureEng.ts`: Domino mode draws both aprons' mortises in the leg, dimensioned from the outside
  faces (depths, centre offset, clearance), the apron end with the Domino centres, the corner-block bolt path and
  its clearance, the centre stretcher into an end stretcher dimensioned, and a Domino schedule.
- Solid stock: one spare button blank per job. check:furniture 81, check:solid-stock 58; engineering,
  pricing-version, drawings, costs, construction, shop-drawing, `npm test`, compat pass.

## 2026-12-15 — Solid stock requirements, optimizer and cutting plan (CS-663)

- **Branch `feature/solid-stock`, off `release/desktop-stage-a`.** The RC3 candidate is unchanged. No pricing, calculation version, shop output or customer project is changed. Nothing is merged or deployed.
- **New files:**
  - `src/model/solidStock.ts`: requirements, glue-ups and laminations, optimizer, outputs A–E, `verifyPlan`;
  - `src/model/solidStockReport.ts`: printable plan with SVG boards, CSV, comparison with the old calculation;
  - `scripts/check-solid-stock.ts`;
  - `docs/development/integration/CLAUDE-SOLID-STOCK.md`.
- **Changed files:** `package.json` (`check:solid-stock`), `docs/development/ISSUE-REGISTER.md` (CS-663).
- **Tests:** `npm run check:solid-stock` 50 passed, 0 failed; `npm test` all model checks passed; `npx tsc --noEmit -p .` clean.
- **Root cause on the pilot job (issued list, unchanged since `1f2f6b1`):** 834 LF recommended, against 334 LF in the new plan for the same parts. Measured per cause in the integration doc. 49 pieces wider than a 1x6 were silently planned on 1x6s.
- **Private, not committed:** the next job's review package (shop drawings, table and bench engineering, solid-stock plan with cutting diagrams, CSV) and the pilot job's comparison. They are in the session scratchpad, marked not released for manufacturing.
- **Owner decisions:**
  - the defect spare %;
  - the next job's table top: 1-1/8" as priced, or 1-1/4" as drawn;
  - laminated legs, or 12/4 and 8/4 rough;
  - whether coffer stock is bought prepped;
  - the pilot job's actual purchased and remaining lumber.
- **Next:**
  1. Codex independently verifies the plan per the integration doc.
  2. Then, with approval and a regression gate, procurement and the shop packet use the new plan.
  3. The bench tenon check gets resolved before release.

## 2026-12-19 — Owner decisions on the next job's furniture; bookcase seam design in discussion

- **Table top:** made from 1-1/4 surfaced stock and finished at about 1-1/8", as priced. The drawn 1-1/4" top is not used. **Legs:** glued up from 1-5/8 with a visible seam. The private plan was rerun on a private copy with the top at 1-1/8": the top now comes from 1-1/4 stock and still verifies.
- **Bookcases (proposed to the owner, not modeled yet):**
  - 1/2" × 1-1/2" fillet strips over seams between cases that stand 1/4" apart, with 1-1/2" of face frame showing either side. Interior stiles 2-1/8".
  - Scribed fillets at the walls, about 1/2" off each wall. Wall stiles 2-1/2".
  - A 3/4" sub-crown with the fillet profile on its bottom edge; profiles no deeper than 1/4".
  - The back extended 2" above the case instead of 3", so the case can be tipped up on the counter under the ceiling.
- **App gaps found:** the seam cover has no profile and no wall version, and a back extended above the case isn't modeled.
- **Next:** the owner confirms the layout. Then it is modeled on a private copy with drawings, and the app gets those parts on a branch after RC3.

## 2026-12-22 — CS-663: the solid stock plan drives the buying and cutting documents; the quote is unchanged

- **Owner decision:** connect the multi-width optimizer to the cut list and leave the quote alone.
- **What uses the plan now:**
  - Cut lists: "Solid stock: what to buy", then a cutting diagram and cut order for every planned board.
  - The job materials sheet's solid stock rows.
  - The purchase list, as a "Solid lumber" record with one line per board size and length. An existing job's "Face frame lumber" record counts as that record, so no second one is drafted.
  - The shop checklist's buy line.
  - The Face Frames tab: a "Cutting plan" section and a "To buy" board list.
- **Unchanged:** `quote.ts` and `faceframe.ts`. The Face Frames tab's single-width tables and totals stay, labelled "Quote basis".
- **Changed files:**
  - new `src/model/solidStockUse.ts`;
  - `src/model/procurement.ts`, `src/shop/fromDesign.ts`, `src/drawings/packet.ts`;
  - `src/ui/FaceFrames.tsx`, `src/ui/JobBusiness.tsx`, `src/styles.css`;
  - tests: `scripts/check-phase4.ts`, `scripts/check-model.ts`.
- **Tests, all passing:**
  - `npm test` (all model checks);
  - check:phase4 97, phase5 76, phase6 54;
  - check:solid-stock 58, costs 43, pricing-version 41, shop-drawing 33, construction 56, drawings 45, release 41, business 97, job-costing 30;
  - check:compat, 0 failures;
  - `tsc` clean.
- **Browser check:** the sample kitchen's Face Frames tab in the preview build shows 5 boards, 50 lf, with diagrams and no page errors.
- **Not done:** the full browser suites. Not merged.
- **Next:**
  1. Codex verifies this integration together with the plan.
  2. Merge only with approval, after the RC3 gate.
  3. The next job's lower fillet size and hinge are the owner's decision; nothing is changed in the design.

## 2026-12-22 — Next job: the owner adopted a new lower cabinet layout (private, design only)

- **Lowers:**
  - 1-1/4" overlay doors on Compact 39C hinges;
  - cases butted, with no lower fillets;
  - interior lowers 1/4" wider, so each lower seam sits under an upper seam;
  - end stiles 2-1/2" plus a scribe extension to the wall;
  - the countertop's manual end overhangs removed, since the stiles now reach the wall.
- **Uppers:** unchanged.
- **Private copy:** the design copy and review package were regenerated; they stay private. Combined source is `5f0ca6a` + `fc400f9`.
- **App checks:** no design or hardware issues; the existing hinge restrictors at the wall ends remain. The solid stock plan verifies clean. The quote and the accepted price are unchanged.
- **Next:**
  - Codex verifies the stock list against this design.
  - The owner enters the change in the job in the app; nothing was written to the real project.
  - Manufacturing and ordering stay on hold.

## 2026-12-22 — Codex independently verified the next job's stock list (adopted lower layout)

- **Verified inputs:** `5f0ca6a` + `fc400f9`; `de3b44b` changes docs only. The private design hash matches.
- **Result:**
  - purchase list passed: 22 boards, 236 LF, 170.83 nominal BF; cutting stock 20 / 220 / 159.50, plus 2 spares;
  - all 116 placements checked by hand;
  - lower layout, counter length and joinery checks passed.
- **Status:** lumber orders and manufacturing remain on hold. The private review pages carry the hold, the yard check and the remaining conditions:
  - dry-fit the furniture hardware;
  - check the real 39C door swing, with the restrictors;
  - confirm the layout in the live job;
  - take two site measurements;
  - get drawing version 2 approved.
- **Noted, not changed:** the printed fraction rounds 3-17/32 to 3-9/16 (sixteenths). Describe the exact model value. Any change to the app's rounding is a separate decision.
- **Next:** the owner's yard check and the conditions above. No orders, substitutions, release or live changes without the owner's approval.

## 2026-12-22 — Integration gate: bookcase fillets + solid stock on the release line

- **Owner approval, 2026-12-22:** merge both branches **after the release gate**. That gate is not passed yet. Still open:
  - ~~the Codex storage check re-run (CS-662)~~: **already passed** on 2026-12-13, on frame `1797178692-c5fa`, candidate `367e578` (`review/rc3-independence` `2ceb7ca`, `CODEX-RC3-SAFARI-RESTART-RESULT.md` "Final RC3 frame re-check"). It wasn't carried into ISSUE-REGISTER or STAGE-B on the release line;
  - ~~the owner's iPad Home Screen check~~: **passed**, reported by the owner on 2026-12-22, on the same trial frame;
  - Stage B approval;
  - S5: `main` fast-forwards to the release line.
- **Branch:** `integration/fillets-solid-stock`, built from:
  - `feature/bookcase-fillets` `5f0ca6a`;
  - `feature/solid-stock` `3440107`;
  - both on the release-line tip `73e5a1f`.
- **The merge:** the only conflict was this log, and both sides were kept.
- **One fix:** `ui-workspace/inventory-map.json` maps "Copy material list" to where it went. CS-663 renamed it: the To buy panel's "Copy the board list", and Quote basis's "Copy the quote's stock list". No test was relaxed.
- **Full regression on the merge, all passing:**
  - `tsc`, the portal type check, `npm test` and the preview build;
  - browser 16, design 72, browser-design 15, drawings 46, phase4 97, business 97, clock 92, phase5 76, artifact-save 32, artifact-copy 44;
  - top-rail 9, construction 56, costs 43, job-costing 30, engineering 35, furniture 81, pricing-version 41, release 41, phase6 54, portal5 46;
  - browser-2d 15, usability (no findings, 45 views), render 37, consultation-packet 6, browser-expenses 9, persistence 43, performance 5, browser-bankrules 9, components 39;
  - shop-drawing 33, expense-review 40, bookkeeping 193, presentation 62, browser-present 25, kiosk 18, browser-clock 13, e2e 15, exchange 188, workspace 97, owner-session 31;
  - compat (0 failures), layout 73, shell 131, inspector 235, browser-exchange 72, solid-stock 58, audit 100, failures 22.
- **Notes:**
  - `check:layout` failed once, on the renamed button, before the map entry. It passed after.
  - `check:shell` was cut off by a 15-minute runner cap, then passed in full without the cap.
  - Rewritten evidence screenshots were not committed.
- **Not done:** no merge into the release line or `main`, and no deploy.
- **Next, when the release gate passes:**
  1. Re-check that the release line hasn't moved. If it has, merge it into this branch and rerun the gate.
  2. Fast-forward the release line and `main` per S5, with this branch on top. Each step needs the owner's go-ahead.
  3. After that, the live job takes the adopted design.

### Stage B done (2026-12-22)

- Live artifact now serves the `367e578` production file (version `1797963289-abbe`); read-back hash `0fc90b8c…45fa`. Record: STAGE-B.md "Stage B done" on the release line (`d9986ab` and the follow-up).
- Backups: production file and the 20 Dropbox designs, kept privately; compare 0 unexplained (production and RC2); smoke passed on the exact file. The shop-data backup was missed before the update: the owner takes it now.
- Next: owner's device checks and **Back up shop data**; then S5 (fast-forward `main` to the release line) and the merge of this branch, each with the owner's go-ahead.
- Owner, 2026-12-22: shop-data backup saved and device checks passed. **Stage B complete.** Next: S5 and this merge, with the owner's go-ahead.

### Merged to main (2026-12-22)

- Owner approved both merges after Stage B. `main` was fast-forwarded to the release line (`b7a5697`), then `integration/fillets-solid-stock` (CS-663 solid stock, bookcase fillets, sub-crown, furniture joinery) was merged as `cfac572` and `main` fast-forwarded to it.
- Merged code is identical to the integration branch (full regression passed there); after the merge: `tsc`, `npm test`, `check:solid-stock` 58 passed.
- Live app is unchanged (RC3 `367e578`). Next: a new release candidate from `main` with its own private trial, review and owner approval before it replaces the live page. Weisberg lumber orders and manufacturing stay on hold; the live job takes the adopted design only with approval.

### Next candidate on the private trial (2026-12-22)

- `run.sh pair` from `533d4c3`: candidate `41af2a12…311d`, production `09e39950…d143`, identical apart from channel and build time; smoke passed.
- `run.sh compare` against the live `367e578` on the 20 Dropbox designs: 20/20 identical (estimates, parts, hardware, checks). The new work changes no saved job.
- Candidate on the private trial, version `1797966069-ad72`; capabilities carried forward. Live page untouched.
- Next: Codex review of the trial, then one owner yes to put the production file of this pair on the live page (same steps as Stage B, Claude runs them).

### Back plywood check (2026-12-23)

- Owner request: when a design is built, look at the sheet layouts and say whether the 1/2" back plywood is used well, or whether backs from the 3/4" case plywood would buy less.
- `src/model/backSheets.ts` `backAdvice(p)`: lays the sheets out both ways (the job's back thickness, and backs at the case thickness) and compares the back plywood's yield, sheet counts and, when priced, sheet cost. Verdicts: `switch`, `low-yield` (under 60% used, switching costs more), `fine`, `none`. Parts that still need 1/2" (toe kick skins, hand-entered parts) are named. Advice only.
- UI: `src/ui/BackSheetsNote.tsx` in Shop › Cut lists › Job totals, with a one-click switch to backs at the case thickness (Undo restores). One line on the Estimate on a switch only.
- Checked privately on the saved designs; no real job was changed.
- Tests: `npm run check:back-sheets` 11 passed (fictional sample); `npm test`, `check:drawings` 46, `check:layout` 73, `check:usability` no findings, `tsc`.
- 2026-12-23, owner: the solid-stock estimating allowance (E) is 10%, not 15% (`defaultSolidStock.estimating`). E is a pricing figure on the stock plan only; the purchase (D, with its 10% spares) and the quote are unchanged. The comparison text now shows the job's own face-frame waste setting instead of a fixed "15%". Tests: `check:solid-stock` 58, `check:back-sheets` 11, `npm test`, `check:phase4` 97, `check:phase5` 76, `tsc`.
- 2026-12-23, owner: face frame lumber waste 10% (was 15%). New calc key `ffWaste` (`quote.calc`, CS-611 pattern): a job whose price had already gone out (published, signed, contract, or past To quote) is stamped 1 and keeps 15%; any other job is stamped 2 (10%) and keeps it through publishing and signing. On the saved designs, only three unsent quotes change (slightly lower). Tests: `check:solid-stock` 65 (new waste and lifecycle checks), `check:pricing-version` 41 unchanged and passing, `npm test`, `check:phase4` 97, `check:costs` 43, `check:business` 97, `check:job-costing` 30, `check:compat`, `check:phase5` 76, `check:furniture` 81, `check:drawings` 46, `check:exchange` 188, `tsc`.
- 2026-12-23, owner approved: face frame waste 10% merged (main = release = 7da26a7) and put live. Release pair built (`run.sh pair`, candidate and production differ only in channel and build time); compare against 23e0fe1 on the 20 saved designs: 17 identical, the 3 expected unsent quotes lower; smoke passed; served index.html checked against the sent file. Rollback: the 23e0fe1 production file.
- Next: pilot job design file in Dropbox updated to the adopted 1-1/4" overlay layout by the owner (one-click save page, conflict-checked against the Dropbox revision); then drawings for manufacturing release after verification.
- 2026-12-27, owner: meeting notes and sketches can no longer be lost. Sketch pages are kept with the visit in the design (`Visit.pages`), so they save with the job in the app, on the device and to Dropbox; the Meeting screen saves to Dropbox by itself a few seconds after a change (`saveToDropbox({ quiet: true })`, which never replaces a newer copy in Dropbox); earlier visits' notes show on the Notes tab and earlier sketches open from the Sketch tab; opening the screen no longer adds an empty visit (it was written into the job and could save over a newer copy); a sketch left in the old device-wide slot is offered back, never attached to a job without the owner's choice. Also: separate toe kick base on 2x4 sleepers (`CabinetBase.sleepers`: ladder 2" shorter on two 2x4s flat, 1-1/2" for the 2x4 and 1/2" for shims because the carpet crushes by an unknown amount, shimmed to the case height measured from the ceiling, toe kick skin ripped to fit last, the carpet note only where carpet is cut back), and the assembly steps no longer say to cut a toe notch on a case with no notch. Tests: new `check:meeting-base` (13).
- 2026-12-27 release: production file from 613a02a is live (meeting notes and sketches autosave; sleeper base with shim allowance). Release suites passed: test, meeting-base 13, drawings 46, phase4 97, solid-stock 65, pricing-version 41, compat, exchange 188, business 97, costs 43, job-costing 30, phase5 76, furniture 81; compare 20/20 identical to the previous production build; smoke passed. Not run: check:layout (browser check hung in this container; not part of the accepted release suite). Next: owner tries the Meeting screen on the iPad (type a note, draw, wait for "Saved to Dropbox"); open the pilot job from the app's "Design sent by Claude" and save it.
- 2026-12-27, owner: furniture joinery was hard to find (the shop set has one overview sheet per piece; the engineering set with joinery, Domino settings and part drawings was only a download inside the furniture builder). Now: saving the shop drawings or the shop packet to Dropbox also saves each table's or bench's engineering set beside them; the piece's shop sheet points to it; the engineering set's stock column is labeled a rule of thumb and points to the job's solid stock list for buying (it no longer quotes a 15% buy figure). Tests: check:drawings 46, check:furniture 81, test, phase5 76, exchange 188, compat; compare 20/20 identical to 613a02a; smoke passed. Released 2026-12-27 from 24226c6. Next: owner saves the pilot job's shop set from Drawings (Shop drawings, then Save to Dropbox) and confirms the engineering sets land beside it.

### Fabrication support and shop drawing audit (2026-12-28)

- Owner request: revised door quote request for the pilot job, a compact manufacturing packet for today's fabrication, then a permanent redesign of the drawing and print system.
- Pilot job deliverables are private (gitignored `review-build/`), built from the saved design revision and the app's own parts list (build 24226c6). No design file, price or order was changed or submitted.
  - Door quote request (1 page plus CSV) and an internal check: all 10 doors reconcile to the face-frame openings (opening + 2 × overlay − pair gap). The comparison is against the last design before the 1-1/4" overlay. Every door changed; the count did not.
  - Compact packet: 8 Letter landscape pages. Run overview, 2 family pages with per-variant dimension schedules, sheet goods, solid stock (from the accepted list), face frames, run items, doors, hardware, and the furniture tables. It replaces reading 37 tabloid sheets.
  - Open items raised: hinge boring code vs the Blum part; two door opening restrictors are drawn but not on the hardware order; no hole size for the upper downlights; the contract says the table top is 1-1/4" thick but the drawings say 1-1/8".
- `docs/development/SHOP-DRAWING-AUDIT.md`: page counts, causes of the paper use, industry comparison and the P4–P10 plan on branch `feature/compact-shop-packet`.
- Last safe commit: this docs commit on `feature/compact-shop-packet` (from main a33a957). Tests: none run (docs only).
- P4 and P5 (same day, owner: start the redesign):
  - `src/model/families.ts` classifies cabinets as A identical, B same construction (sizes or mirror differ, with an exception list) or C its own family. It compares parts, sizes, positions, notes, settings and restrictors, never appearance.
  - `src/drawings/runSchedule.ts` adds a cabinet schedule sheet per wall to the shop set, after the details. Differences are bold, underlined and marked ◆.
  - `scripts/check-families.ts` covers 1/32", 1/16" and 1/8" narrower, 1/16" taller, 1/32" shallower, mirror wall ends, an extra shelf and a different door style.
  - `check-model.ts` shop-set positions are updated for the new sheet.
- Owner's independent order check (same day): the six 14-29/32" doors are marked quote-only, with the pair-gap risk. Counter length and solid-stock LF are flagged as revision differences. Register entries CS-670 to CS-676.
- Tests: `tsc` clean; `npm test` all passed; `check:families` 23; `check:drawings` 46; `check:shop-drawing` 33; `check:top-rail` 9; `check:phase4` 97; `check:phase5` 76; `check:phase6` 54; `check:exchange` 188; `check:furniture` 81; `check:meeting-base` 13. Not run: browser suites.
- Eagle order fixes (owner: fix the Eagle order first): CS-670 to CS-672, described in the register. Pilot replay: line 1 is quote only (rounding up leaves a 1/16" gap, rounding down 3/16"; Eagle's ±1/16" a door is taken up with the hinges' side adjustment, per the owner), 3 left and 3 right, 2 restrictors. The pilot's price is unchanged.
- Tests: `tsc` clean; `npm test` all passed; `check:eagle-order` 26; `check:families` 23; `check:drawings` 46; `check:phase4` 97; `check:phase5` 76; `check:phase6` 54; `check:costs` 43; `check:job-costing` 30; `check:release` 41; `check:shop-drawing` 33; `check:portal` exit 0; `check:portal5` 46; `vite build` ok. Not run: browser suites.
- P6 family sheets (owner: build family sheets):
  - The shop set is now laid out by family by default. The typical build keeps its full set, which notes the family and points to the other sizes.
  - Each other size gets one sheet: its own face frame, front elevation and side (or section), with the differences in bold and ◆. It lists only the parts that differ, numbered as on its labels.
  - A mirror image shares its partner's sheet. Run parts (toe-kick ladder, top, sub-crown) are listed under the cabinet that carries them, on a sheet of their own.
  - Drawings → Shop drawings keeps the detailed layout (a full set for every identical group).
  - Pilot: 19 sheets instead of 31.
- Tests: `tsc` clean; `npm test` all passed (the shop-set count now checks the detailed layout, and the family layout is never longer); `check:families` 32; `check:drawings` 46; `check:shop-drawing` 33; `check:release` 41; `check:portal` exit 0; `check:portal5` 46; `check:eagle-order` 26; `vite build` ok. Not run: browser suites.
- Independent review (Codex, `dea6bd5`) cherry-picked as `e33fb33`. Its two failures are fixed:
  - The exact signature now includes each door's hinge edge, position and cups, and the slide lines (`families.ts`). Opposite-handed cabinets are separate variants, mirrors are paired, and a "HINGED LEFT/RIGHT" exception is shown.
  - `src/model/shopIds.ts`: a stable shop code per cabinet from its internal id, never from its name (C-XXXX). A cabinet whose name is shared gets the code added to its tag. The run schedule has a shop code column.
- Tests: `check:codex-families` 12/12; `check:families` 32; `npm test` all passed; `check:drawings` 46.
- Paused on owner request for the pilot's production documents (private, not in the repo). Next action after that: P7 operation reports. Nothing released.

## Pilot-job production documents (paused P7–P10 for this)
- Last safe commit: e06e6ab (feature/compact-shop-packet), plus this note.
- Changed: src/drawings/views.ts (run-length parts drawn only across their carrying cabinet in the front elevation; the section's projection dimension moved to its own line), src/model/doorSwing.ts (walls named from the cabinet's front), src/drawings/packet.ts (exports plywoodCutSheets / solidCutSheets / optimizedSheets for separate documents), scripts/check-model.ts (restrictor wording expectation).
- Tests: npm test (all model checks), check:drawings 46, check:shop-drawing 33, check:families 32, check:codex-families 12, check:eagle-order 26. Drawing QA on the pilot shop set: no findings.
- Production PDFs were generated outside the repo from one design file (checked by SHA-256): 8 separate documents (cabinet shop drawings, plywood cut list and layouts, solid-stock cut list and board layouts, two furniture engineering sets, furniture solid stock). Solid stock is one combined plan for cabinets and furniture.
- Open (owner): downlight fixture/cutout spec; which lumber list was physically bought.
- Next action: resume P7 operation reports.
- Follow-up: the owner bought the 236 LF list. Planner gains `bought` inventory boards (own thickness, end trim; CS-677); solidCutSheets can draw a given plan. Pilot solid-stock documents re-issued on the bought boards: 3/4" re-planned, other thicknesses identical to the released layouts (checked by script), 20 of 22 boards used. Tests: npm test, check:solid-stock 68, check:drawings 46.
- Independent review cebdfb0 addressed for the pilot documents (see CS-676 follow-up). Tests: npm test, check:furniture 90, check:solid-stock 68, check:drawings 46, check:shop-drawing 33, check:families 32, check:eagle-order 26, codex-families pass. Next: CS-675 items from cebdfb0, then P7.
- Top attachment `buttons-figure8` added (model, engineering drawing, hardware, stock count); pilot table documents re-issued as Rev 2. Tests: npm test, check:furniture 98, check:solid-stock 68, check:drawings 46.
- Sub-crown drawn on every wall section plus crown build-up detail; plywood cut diagrams with sizes and size colours on every piece. Pilot shop drawings re-issued Rev 2, plywood layouts Rev 1. Tests: npm test, check:drawings 52, check:shop-drawing 33, check:families 32.
- `topAsBought` for wood tops (check:solid-stock 71). Pilot documents re-issued: shop drawings Rev 3, plywood cut list Rev 1, plywood layouts Rev 2, solid stock cut list and board layouts Rev 3. Tests: npm test, check:solid-stock 71, check:drawings 52.
