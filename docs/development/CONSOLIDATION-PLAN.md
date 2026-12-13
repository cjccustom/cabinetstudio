# Integration and branch consolidation plan (CS-660)

Status: proposed, for owner review; updated 2026-12-12 (§11). Nothing here has been merged, deployed or published. Every step marked **(approval)** waits for the owner.

Prepared on `sprint/ui-workspace` after W9 stage 6 was accepted at `15c9a06`. Facts below were taken from the remote refs fetched on 2026-12-11.

## 1. Recoverable checkpoints

| Checkpoint | Ref | Commit | Notes |
|---|---|---|---|
| Accepted W9 stage 6 (desktop) | `baseline/cs-659-w9-stage6` (branch, pushed) | `15c9a06` | The development baseline to return to. An annotated tag `w9-stage6-checkpoint` was refused by the remote (the push hung up); the branch holds the same commit. |
| Desktop release candidate before W9 | `baseline/cs-654-desktop-rc1` | `3dd352a` | Unchanged. |
| Codex's scan-to-design checkpoint | `mobile/m3d11-device-commissioning` | `31594d1` | The tip of the whole mobile chain (below). |
| Production app and portal source | `main` | `1f2f6b1` (2026-11-28) | The common base of every branch. |

## 2. Branch ancestry

- **`main` (`1f2f6b1`)** is an ancestor of every desktop and mobile branch. Nothing has landed on it since 2026-11-28.
- **Desktop: `sprint/ui-workspace`** is `main` plus 135 commits before this checkpoint. It contains every other desktop branch: `audit/phase-1`, `audit/phase-2`, `phase-3` to `phase-6`, `shop-clock`, `ios-ci`, every `sprint/*` (bookkeeping 7c, automation and review, cabinet shop drawings, component materials, consultation-ready, cost reconciliation, customer presentation, engineering verification, furniture components and construction, job costing, library and Pope pilasters, release integrity, render quality, usability), `wip/cs-637-top-rail` and both baselines. None of them holds a commit the desktop branch lacks.
- **Mobile (Codex):** the 27 `mobile/*` branches form one linear history: `m0-architecture` → … → `m3d11-device-commissioning` (`31594d1`), 59 commits on top of `main`. Every earlier mobile branch is an ancestor of `31594d1`; none contains desktop work.
- **Not contained in either:** `ios` (one commit: a Mac handoff document for the iPhone build) and `coordination` (27 documentation commits kept by ChatGPT; handoffs go on each agent's own branch, per its WORKFLOW).

## 3. What each side changed, and where they meet

| | Desktop (`main...sprint/ui-workspace`) | Mobile (`main...31594d1`) |
|---|---|---|
| Files changed | 424 | 188 |
| Areas | `src/` (app), `scripts/` (checks), `portal/src` (finance review page and ledger), `vendor/mobile-exchange/` (copied from Codex), `docs/development` | `ios/` (Unified, Mobile, ShopClock, Consultation, tests), `mobile-exchange/` (adapter, desktop workspace, scan-to-design, sync lab, fixtures), `portal/src` (Shop Clock durability and APNs), clock check scripts, `docs/mobile` |
| Changed by both | `portal/src/worker.ts` only | |

- **Textual conflicts: none.** `git merge-tree` of the two tips merges cleanly; `worker.ts` auto-merges (the desktop adds the finance review route and the ledger export; Codex threads `waitUntil` into the clock and RPC handlers, in different hunks).
- **Trial merges (local only, never pushed).** Of `3427eb6`+`4c0e4ca` (this checkpoint) with `31594d1`: `tsc` clean, `check:exchange` 155/0 including the new one-source check (Codex's `mobile-exchange/` and the vendored copy identical), `check:e2e` 15/0. Of `15c9a06` with `31594d1`, earlier: the desktop's `tsc`, `check:portal`, `check:exchange` 130/0 and `check:clock` 114/114, and Codex's own Node tests (`node --test` over the 7 `mobile-exchange/*.test.mjs` files: 34 tests: 33 passed, 0 failed, 1 skipped by the suite itself). Codex's `check-clock-commissioning.mjs` needs Miniflare, which isn't installed here: not run.

## 4. Duplicated modules

| Module | Desktop copy | Codex copy | State |
|---|---|---|---|
| CSX adapter, desktop workspace and identity registry, RoomPlan reader, floor alignment, room proposal, field review, room application (8 modules) | `vendor/mobile-exchange/` | `mobile-exchange/` | Byte-identical (compared in the trial merge, and SHA-256-pinned by `PROVENANCE.json` and `check:exchange`). After a merge both would exist: the one real duplication. |
| Codex's fixtures and two scan-to-design tests | `vendor/mobile-exchange/` | `mobile-exchange/` | Identical copies. |
| Type declarations for the calls the desktop makes (`*.d.mts`, 6 files) | `vendor/mobile-exchange/` | none | Desktop-only. |
| Browser shims for `node:fs`, `node:crypto`, `node:path`, `node:url` | `src/exchange/node/` | none | Desktop-only; they let the same modules run in the browser read-only. |
| Sync lab (`mobile-exchange/sync-lab/`) | not copied | Codex | Not used by the desktop (exchange is manual and off by default). |
| Swift Exchange Desk, native iOS | none | Codex | Native work stays on Codex's branches (CLAUDE.md: separate native iOS work from the application branch). |
| W9 requirements | `docs/development/ui-workspace/W9-JOINT-PLAN.md` | `docs/mobile/W9-SCAN-TO-DESIGN-REQUIREMENTS.md` | Different roles (desktop plan and Codex's requirements); keep both, each pointing to the other. |

No desktop module reimplements exchange or scan-to-design logic: the desktop's own code is the port (`src/exchange/port.ts`), the review UI, the identity binding on the job (`src/model/exchange.ts`), the guards and room-state digest (`src/exchange/roomState.ts`) and the apply wrapper (`src/exchange/apply.ts`), all calling Codex's modules.

## 5. One authoritative source for shared exchange and scan-to-design logic

**Decision proposed:** `mobile-exchange/` at the repository root, as Codex keeps it, is the single source once the branches are integrated.

1. Until integration: the desktop keeps its pinned, unchanged copy. `check:exchange` fails on any byte of drift from `31594d1`, and (new) fails if a `mobile-exchange/` in the same tree differs from the copy.
2. At integration (one commit): delete the vendored `.mjs` files and fixtures, point the desktop's imports at `mobile-exchange/` (one path change in `src/exchange/*`, `scripts/check-exchange.ts`, `scripts/e2e-fictional.ts`), and move the desktop's `*.d.mts` next to them as `mobile-exchange/types/` if Codex agrees, otherwise to `src/exchange/types/`.
3. After integration: a change to shared logic is made once, on the shared directory, with Codex's Node tests and the desktop's `check:exchange` and `check:e2e` both run before it lands. The desktop never edits Codex's modules; Codex doesn't change the functions the desktop calls without a note in the handoff (list in §9).

## 6. Version dependencies

| Area | Requirement | Source |
|---|---|---|
| Node | 22 (checks run on v22.23.5). Codex's modules use `node:*` built-ins only | both |
| Desktop app | React 18.3.1, three 0.169.0, zustand 4.5.5, TypeScript 5.6.3, Vite 5.4.10. Codex's branch leaves `package.json` as on `main` (the desktop only added scripts) | desktop |
| Browser | IndexedDB for the atomic save register, which commits the token and the exact project bytes together (CS-660 integration), with a marker key (`cabinet-studio.project.token`) and a lineage key (`cabinet-studio.project.lineage`) beside the working copy. Without IndexedDB: the Web Locks API. Without either: lineage-checked writes and per-window unconfirmed copies. `check:persistence` shows no silent loss in all three | desktop |
| Exchange format | CSX package and `identity.json` as written by `workspace.mjs` at `31594d1`; authority `cabinet-studio.desktop` | Codex |
| iOS | Deployment target 17.0, Swift 5, XcodeGen (`ios/unified.yml`), RoomPlan | Codex |
| Portal | Cloudflare Workers; Durable Objects `ShopClock` (both sides) and `RecatLedger` (desktop). Miniflare for Codex's commissioning check | both |

## 7. Integration risks and release blockers

Blockers (each needs a decision or work before a release):

1. **Approval.** No merge to `main`, no portal deploy, no app publish without the owner.
2. **Native work stays out of the application branch.** Codex's branch carries `ios/` (about 80 files) with the shared modules. Integration must take `mobile-exchange/` (and Codex's portal changes, separately reviewed) without `ios/`: either Codex cuts a branch from `main` holding only `mobile-exchange/`, its tests and docs, or the integration commit imports those paths from the pinned commit and records it.
3. **Portal changes from both sides deploy together or not at all.** Codex's Shop Clock durability and APNs changes and the desktop's finance review route and `RecatLedger` Durable Object touch the production worker. The deploy needs its own plan (Durable Object migrations, a rollback) and approval. The finance route stays read-only and owner-gated as built.
4. **No device evidence.** Scans, readings and captures are synthetic. Real RoomPlan captures, the Exchange Desk on the Mac, Safari and the iPad haven't been run by the desktop. Codex's open production-integrity and pairing items (MS-027, MS-028 in the coordination handoffs) remain theirs.
5. **The vendored copy must go** in the integration commit (§5), or the tree has two copies of the same modules.

Risks, not blockers:

- The exchange feature stays off by default; turning it on for the shop is a separate owner decision.
- Applying scanned openings to an existing room, and non-rectangular rooms, are not built (owner decisions; unchanged from stage 6).
- ~~In a browser without IndexedDB two windows saving in the same millisecond can lose one change silently.~~ Closed on `integration/w9` (`b7a3816`, `e7f2c49`): 0 silent losses in 12 simultaneous rounds in each browser mode.

## 8. Proposed sequence

| Step | What | Who | Gate |
|---|---|---|---|
| S0 | Checkpoints recorded (§1) | Claude | done |
| S1 | Shared modules ready to integrate: `31594d1` confirmed as the pin by Codex (W9-INTEGRATION-HANDOFF) | Codex | approved 2026-12-12; **done** |
| S2 | `integration/w9` from `a849fb4`: import the shared directory, remove the vendored copy, switch imports (Codex, `6a10db0`); desktop persistence, release and check follow-ups and the full browser gate (Claude) | Codex and Claude | approved 2026-12-12; **done**, awaiting independent review |
| S3 | Portal: review `worker.ts` from both sides together; write the deploy and rollback plan | Claude and Codex | brief (Codex) and review (`integration/PORTAL-WORKER-REVIEW.md`) prepared; **(approval)** before applying it or any deploy |
| S4 | Native iOS stays on `mobile/*`; the app release doesn't include `ios/` | Codex | — |
| S5 | `main` fast-forwards to the integration branch (it is an ancestor, so no merge commit) | owner | **(approval)** |
| S6 | Publish the app and deploy the portal | owner | **(approval)** |

## 9. Existing business functionality carried by the desktop branch

Pricing (the owner's pricing policy, unchanged; benchmarks rerun for this checkpoint), estimating and job costing, construction and engineering, shop drawings, cut lists and hardware orders, customer presentation and portal pages, bookkeeping review (read-only, owner-gated writes), Shop Clock and kiosk. None of it is changed by Codex's branch except the Shop Clock worker code (§7, item 3).

## 10. Handoff to Codex

- The desktop uses, unchanged from `31594d1`: `adapter.mjs` (read and review), `desktop/workspace.mjs` (`catalog`, `review`, and under Node the workspace commands for fixtures), `desktop/workspace-identity.mjs`, and `scan-to-design/{roomplan,floor-alignment,room-proposal,field-review,room-application}.mjs`: `readRoomPlanExchange`, `proposeRoom`, `digestJSON`, `compareFieldMeasurements`, `planRoomApplication`, `applyRoomApplication`, `undoRoomApplication`. Please flag any change to these in your handoff.
- No defects were found in Codex's modules. One desktop defect was found and fixed by the fictional end-to-end job: creating a room from a scan dropped the job's earlier application history (`bindRoom`).
- Questions for Codex: (1) Is `31594d1` the pin for integration, or will you cut a shared-only branch? (2) Should the desktop's `*.d.mts` live in `mobile-exchange/types/`? (3) Are there newer shared-module changes in progress the desktop should wait for?
- The desktop will not touch `ios/`, Swift or the sync lab.

## 11. State on 2026-12-12: release line, browser parity and what is left

This section brings §1–§8 up to date. It doesn't replace them. Facts come from the remote refs fetched on 2026-12-12.

### Authoritative integration target

`release/desktop-stage-a` is the authoritative application line. Its history runs `main` → `sprint/ui-workspace` → `integration/w9` (`e48a857`) → RC2 (`ef612d1`, accepted, kept on `checkpoint/desktop-rc2-accepted`) → Stage A (`dea7a83`, `9453bd1`) → this change. Every Claude branch is an ancestor of RC2: `main`, all `sprint/*`, `wip/cs-637-top-rail`, `library/pope-pilasters`, `sprint/ui-workspace`, `integration/w9` and both baselines. No branch holds application work that this line lacks, so no further merge is needed to collect it. S5 is still a fast-forward of `main` onto this line, with approval.

| Line | Tip | Relation to the release line | Action |
|---|---|---|---|
| `main` | `1f2f6b1` (2026-11-28) | Ancestor | Fast-forward at S5 **(approval)** |
| `integration/w9`, `sprint/ui-workspace`, all `sprint/*`, `wip/cs-637-top-rail` | — | Ancestors: completed and contained | Nothing to merge. Keep the branches as history. |
| `release/desktop-rc2` = `checkpoint/desktop-rc2-accepted` | `ef612d1` | Ancestor; the accepted candidate | Rollback point for the release line |
| `review/desktop-rc2-mac` (Codex) | `180eb41` | One documentation commit on RC2 | Results recorded below. Bring the file across with Codex's agreement; don't rewrite it. |
| `mobile/m3d11-device-commissioning` (Codex) and the 27 `mobile/*` branches | `e4512d6` | Not contained, on purpose (S4). The shared `mobile-exchange/` modules are identical to the `31594d1` pin. Codex's 3 later commits change only `ios/` and `docs/mobile`. | Kept separate. The release doesn't carry `ios/`, Swift or the sync lab. |
| `coordination` | `b6d14ff` (2026-11-30) | Documentation only, stale | No action |
| Portal (`portal/src`) | Release line | The combined worker review (S3) isn't applied or deployed | **(approval)**, separate from the app |
| QuickBooks and bookkeeping | Release line (review pages, owner-gated writes) | Read-only in this work. No live financial change. | — |

### Browser parity: why the improvements aren't in the live app

- **One app, one build.** The "desktop" release and the browser app are the same single-file build (`npm run build:preview`, entry `index.html`) and the same `src/` core. No entry point, feature flag or service worker separates them. Width changes only how the panels fit (`App.tsx`). Nothing is gated to desktop.
- **The live app is old.** The production artifact runs the build from 2026-11-28: merge `4037a47`, Phase 5. Its `src/` is identical to `main` `1f2f6b1`. It was captured and hashed for Stage B (`release/STAGE-B.md`). The job name tooltip shows the build (`__BUILD__`, commit · build time), so the owner can check which build is open.
- **Undeployed:** the whole CS-654 workspace interface (W1–W8), W9 scan review and scan-to-design (off by default), CS-637(B), the RC2 save safety work, and this change.
- **Where they can be seen now:** the private Stage A trial artifact, which runs RC2 `ef612d1`.
- **What blocks the update:** Stage B (replacing the production artifact) waits for owner approval and one remaining check. That check: a fictional project's save, reload and full Safari restart in the real artifact frame, plus close and reopen from the iPad Home Screen (Codex's finding below). No code dependency blocks it.

### Codex's independent Mac verification (`180eb41`, recorded, not rerun)

- **Setup:** Safari on an M1 MacBook Air, built from RC2.
- **Passed:**
  - coordinated saves, recovery, missing-API "Saving paused" and a private window;
  - 15 routes at 3 window sizes (45 visits), with no overflow or clipped controls;
  - `check:exchange` 188/188 and `check:clock` 92/92;
  - the kiosk fix, confirmed at its failure point.
- **Open:** in a cross-site sandboxed frame used as a stand-in, project storage did not survive a full Safari quit. Codex states the stand-in isn't the real artifact frame. The Stage A trial is the place to check it, and the result decides Stage B for that access path.
- **Not run:** Playwright WebKit crashed on that Mac, so Safari evidence is from native runs.

### Measured comparison of production and the candidate

- **Setup:** Playwright Chromium, fictional sample kitchen, design workspace.
- **Screenshots:** kept outside the repository; described in the Codex handoff.
- **Both builds:** start with no page errors and no horizontal overflow.

| Window | Production (4037a47) | Candidate (release line) |
|---|---|---|
| 1280×800 | design view 41% of the window | 47% |
| 1440×900 | 47% | 50% (85% in Focus, F) |
| 1920×1080 | 60% | 61% |

- **Production:** a two-row header with 14 page tabs and 6 view tabs, then a row of file buttons. A toolbar sits over the view, and the layout-issue panel and Add palette sit on the canvas.
- **Candidate:**
  - five workspaces on a left rail, and a one-row header with the workspace's stage tabs;
  - one design toolbar: Add, 3D/Plan/Elevation, a camera or orbit menu, Show, Capture, Focus and panel toggles;
  - Outline and Library on the left, and a docked inspector with collapsible sections on the right;
  - a status bar for issues, selection, view hints and estimate, and a small zoom cluster in the corner.

### Design workspace review (owner's clutter concern)

- **Implemented and preserved (CS-654 W1–W8, accepted):**
  - **Header and navigation:** the primary layout, view selection in one segmented control, and a toolbar grouped by task. Options tabs above the view are gone; there is one navigation hierarchy (rail › stage › panel tab).
  - **Context:** tools that appear only for their view, for example Camera in Plan instead of Orbit.
  - **Panels:** the inspector replaced the Editor, with field parity tested. The left and right panels resize and collapse, and Focus mode works.
  - **Consistency:** one toolbar across 3D, Plan and Elevation.
  - **Tests:** the workspace and layout suites cover these.
- **Not a new redesign.** The discrepancy the owner sees is deployment, not missing work.
- **Remaining observations for after the browser update** (no change made now):
  - with both panels open, the design view is about half the window at 1440×900, so a narrower default right panel below 1600 px is worth considering;
  - the Room inspector lists many collapsed sections;
  - "+ Room" and "+ Alternative" stay in the header outside Design.

  Owner feedback from real use of the updated build should decide these.

### CS-637 clarification (owner, 2026-12-12) and ownership

- **The rule:** the top rail's bottom edge is at least 1/2" below the cabinet top's **underside**. That is at least 1-1/4" below its outside face with 3/4" stock.
- **Ownership:** **Codex has primary responsibility** for verifying the rule, the manufacturing geometry and the drawings. Claude doesn't change the CS-637 geometry or drawings meanwhile.
- **Claude's read-only probe** (fictional) found:
  - extended rails (over 2") already meet the rule, measured from the underside with actual thickness;
  - frameless has no lap;
  - normal rails under 1-1/4" (3/4 stock) give less than 1/2", with no check;
  - the Top rail lap setting accepts values under 1/2". Stage B documents 1/16" for preserving one job's issued output.
- **Where the details are:** the findings and questions are in `integration/CODEX-HANDOFF-CONSOLIDATION.md`.

### Release architecture

`release/RELEASE-PROCESS.md` covers:

- channels (development, integration, release candidate, production);
- the build manifest, shown in the File menu, embedded in the page and written to `build-manifest.json`;
- branch rules: short-lived working branches, one release line, `main` fast-forwarded after each production release, `mobile/*` pinned rather than merged;
- the release steps and rollback.

### Top rail lap drawing (owner concern, 2026-12-12)

- **What was wrong:** the cabinet section didn't show where the top rail ends. Its height chain ran from the top of the cabinet to the case top's underside ("5 1/2" under a 6" rail). The 1/2" the rail laps below the case top wasn't dimensioned or named, so the drawing read as if the case top sat at the rail's bottom edge.
- **What was not wrong:** the parts, cut list and side layout were correct per the approved CS-637(B) rule.
- **Fix:** the section now adds the rail's bottom edge to the chain and names the reveal below the top's underside. For example, "6" rail: 1/2" below the top's underside", or 13/16" under a 1-1/2" rail with a flush top. It goes to Codex for review under the CS-637 ownership above.
- **Check:** `check:drawings`.
- **Effect on outputs:** drawings only. Cut sizes and prices are unchanged.

### 2026-12-13: CS-637 integrated, RC3 candidate

- **Codex's corrections are integrated unchanged.** `review/cs-637-construction` (`1580dc5`, `f997faf`) was merged at `ee27301`.
- **One section implementation:** Codex's model-derived reveal dimension (`topRailSection`, "DO NOT CUT" below 1/2"). Claude's earlier chain point, note and two checks were removed at the merge.
- **RC3 = `4a0bf91`**, which contains:
  - the redesigned workspace;
  - the CS-637 rule with its manufacturing blocks;
  - the corner fix;
  - the build manifest;
  - all of RC2.
- **The trial:** RC3 is published to the private Stage A trial (version `1797161130-a151`). The production file for Stage B was built from the same commit and proven identical apart from the manifest. Hashes are in `release/STAGE-A.md`.
- **Private comparison:**
  - against RC2: 19/19 identical;
  - against production: 16 identical, 3 extended-rail only, 0 unexplained;
  - no real design has a corner cabinet.
- **Rollback points:** the captured production file, and RC2 (`checkpoint/desktop-rc2-accepted`).
- **Branch status:** `review/cs-637-construction` is now contained in the release line. Leave it as history.

### Remaining sequence

1. **Codex** reviews the exact RC3 trial:
   - provenance;
   - a fictional edit surviving a **full Safari quit and relaunch** in the real artifact frame;
   - the CS-637 blocks in the browser.

   See `integration/CODEX-HANDOFF-CONSOLIDATION.md`.
2. **iPad Home Screen** close-and-reopen persistence. This needs the shop's iPad.
3. **Owner** confirms the fabrication state of the affected jobs: fully fabricated, partly fabricated or not cut (`release/STAGE-B.md`).
4. **Stage B (approval):**
   - back up the designs and the shop database;
   - publish the RC3 production file to the existing artifact;
   - run the checks after the update.
5. **S5 (approval):** fast-forward `main` to the RC3 commit's line.
6. **S3 and S6 (approval):** the portal, separately.
7. Mobile commissioning continues on `mobile/*`.

## Integration checkpoint

The [W9 integration handoff](W9-INTEGRATION-HANDOFF.md) records the accepted source pin, declaration placement, single-source import and independent verification. It also records the remaining persistence, browser and physical gates. The [combined worker review](PORTAL-COMBINED-REVIEW.md) tracks the separate portal work.
