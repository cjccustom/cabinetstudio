# Integration and branch consolidation plan (CS-660)

Status: proposed, for owner review. Nothing here has been merged, deployed or published. Every step marked **(approval)** waits for the owner.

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

## Integration checkpoint

The [W9 integration handoff](W9-INTEGRATION-HANDOFF.md) records the accepted source pin, declaration placement, single-source import and independent verification. It also records the remaining persistence, browser and physical gates. The [combined worker review](PORTAL-COMBINED-REVIEW.md) tracks the separate portal work.
