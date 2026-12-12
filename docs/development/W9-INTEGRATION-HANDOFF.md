# W9 consolidation handoff

Desktop baseline `a849fb441d216850683878547ea619c5bf7760a3` on `sprint/ui-workspace`. Shared source pin `31594d151e069f7eea6b513b8a188d759e9a72ff` on `mobile/m3d11-device-commissioning`. Review branch `integration/w9`.

## Decision for Claude

Use `31594d1` as the shared implementation pin. There is no later pending shared code needed for this integration. All 15 desktop-vendored code, test and fixture files matched both the upstream checkpoint and the recorded hashes. Import only the shared Node implementation, tests and fixtures at `mobile-exchange/`. Use the seven W9 `.d.mts` files next to their corresponding modules for TypeScript resolution. The provenance manifest now identifies both source commits. No parallel hand-maintained module copy is needed. Keep the native app, native Exchange Desk, synchronization prototype and mobile clock worker changes in their separate paths and branches. The desktop W9 feature remains off by default.

The gate for changes to the shared directory is the shared Node tests, desktop `check:exchange` and fictional `check:e2e`. Also run the Swift-to-Node field-measurement check if the wire format or measurement semantics change, and the browser exchange check when presentation or approval changes. Keep strict test expectations for the actual existing W9 application, including exact-revision preview/apply, before/after measurements, cache refresh, undo and redo, and manufacturer release safeguards. A source import alone cannot authorize an archive, a design edit or release.

The desktop imports remain a thin port onto the shared modules. The integration also renames the route table to `workspaceRoutes.ts`. On the Mac’s case-insensitive filesystem, TypeScript resolved the sibling `Shell.tsx` and `shell.ts` imports as a casing collision. The route table is unchanged.

## Physical handoff

The existing fixture retains the exact signed project publication at sequence 1 and its two Mac device registrations. The saved private interface is still available. Both Mac refresh credentials have expired. If LAN testing resumes, recover each key through the existing same-key invite flow and retain the registrations and feed. The issuer CA remains valid; renew the short-lived server leaf under it when needed. Issue fresh mobile invitations only after both Lab Files pickers are ready. Keep the listener off when the test is idle.

For the shortest physical route, an isolated manual W9 workspace is staged using the existing fictional PDFs and standard workspace adapter. It issues **W9 Fictional RoomPlan Project**, with Kitchen and Pantry on the Main floor and Loft on a separate Upper floor. No pre-made scan is inside it. The scope, room IDs and archive were verified. This fixture leaves the earlier signed feed and original workspace untouched.

For one practical device session, import the same issued file into each existing Build 5 installation, then capture Kitchen and Pantry in one foreground session. Capture Loft independently if there is time. Share one scan-only CSX directly to the iPad, examine the grouped main-floor models and separate loft, and return one synthetic visit to the Mac for exact issued-base review and W9 reference and apply checks. The operator should check archived original JSON and USDZ hashes and source revision provenance.

Build 5 predates the structured `fieldObservation` UI and wire fields added at `31594d1`. Its legacy tape or laser labels cannot supply the verified observations used to update existing W9 design dimensions. The installed apps can cover the capture, floor handling, manual transfer, native review, return, and scan-estimated new-room or reference path. A complete physical **verified-dimension update** needs a separately authorized newer signed Lab build. Do not use a manual relabel or synthetic metadata to count that hardware gate.

## Release blockers to coordinate

- Current desktop `saveRegister` claims the next token in IndexedDB before the actual localStorage write. A process interruption or a failed write can leave the register ahead of the durable project. The failed-write recovery force can also replace a later claim, and the no-IndexedDB and pagehide paths still perform an unguarded cross-window check and write. Claude should own the persistence correction on the desktop side: a single authoritative atomic commit of revision plus exact project bytes, startup recovery keyed to that committed state, and a fail-closed fallback that preserves individual recoverable drafts without overwriting the last good project. Rehearse interruptions, quota failures, blocked storage, concurrent saves, explicit conflict recovery and export/import before release.
- Keep physical RoomPlan continuity, native iPad intake, real-device measured return and W9 application separate from synthetic test acceptance.
- The [combined portal worker review](PORTAL-COMBINED-REVIEW.md) is separate. Neither a clean type check nor a desktop release should carry an implicit worker deployment.

## Verification on the integration branch

| Check | Observed result |
| --- | --- |
| Source provenance and layout | All 15 pinned files byte-identical to both checkpoints. The duplicate implementation directory is gone and the seven declarations resolve beside the shared modules. |
| Type checks and preview | Desktop TypeScript, desktop checkpoint portal TypeScript and the single-file preview build passed. The portal type check covered only the desktop branch’s existing worker. |
| Shared and W9 engine tests | Shared Node suite 15/15, `check:exchange` 155/155 and fictional `check:e2e` 15/15. Covered existing and new room apply, provenance, undo, duplicate and stale rejection, export/import and recovery copies, cache refresh, and blocked manufacturing release with scan data alone. |
| Other desktop regressions | 22 of 28 attempted suites passed. The six browser-dependent suites stopped at launch because the Playwright Chromium runtime is absent. The W9 browser exchange attempt using installed Chrome exited with SIGABRT before tests. Browser interaction and the full integrated browser gate remain open. |
| Benchmark comparison | All ten pricing, cost and labor totals matched a separately generated `a849fb4` baseline. The cabinetry, construction, furniture, benchmark and cost verifiers reported zero failures. |
| Physical | Prepared and checksummed the manual issue. Neither phone nor tablet was operated or updated during this checkpoint. The retained LAN fixture was left stopped. |


## Physical workflow checkpoint

Finder confirmed delivery of the exact fictional issued CSX to both existing Build 5 installations. The owner located RoomPlan capture after the guidance identified the compact Room Scans toolbar control, reported a saved scan, and reported viewing scans individually. The compact toolbar did not make the multi-room action discoverable by name. No combined view or shared capture origin was confirmed. The device used to view the individual scans was not confirmed, and no scan-only or visit-return CSX reached the Mac. Independent floor handling, iPad intake, exact return approval and W9 application therefore remain open. The saved device scans and both isolated fixtures are available for resumption.

The walkthrough required the owner to navigate several app and Files screens. Stop short of repeating that walkthrough. Reuse existing saved captures. Before requesting another hardware session, verify what can be staged and collected without the owner. Favor one explicit in-app handoff for the selected project, with system sharing and a visible result. Keep explicit archive approval and verified measurement semantics. Count mobile-to-desktop acceptance only after the actual returned bytes have been checked.
