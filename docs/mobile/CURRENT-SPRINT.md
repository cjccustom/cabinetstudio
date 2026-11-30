# Current sprint: M0, architecture and development roadmap

- **Track:** Cabinet Studio Mobile (native Apple), separate from desktop Phase 6.
- **Branch:** `mobile/m0-architecture`, from `main` 1f2f6b1 (the deployed baseline). It doesn't include or touch the desktop `sprint/…` branches.
- **Status:** complete, pending the owner's review.

## Scope

**In:**
- a review of the existing mobile-related code;
- the architecture, data contracts, roadmap M0 to M8, acceptance criteria and issue register;
- the backend changes identified (not made).

**Out:**
- any app, portal or backend code change;
- deploying, merging, or changing the live portal;
- new features in the desktop app;
- changes to selling prices.

## Reviewed

| Area | Files |
|---|---|
| Room Scan app | `scanner/CJC Room Scan.swiftpm/` (App, ContentView, ScanController, ScanFile, Package) |
| Shop Clock app | `ios/project.yml`, `ios/ShopClock/App/*`, `Shared/*` (ClockStore, Models, Intents, LiveActivity), `Widgets/*`, `ci_scripts/` |
| Importer | `src/model/roomScan.ts`, `src/model/photoRoom.ts`, `src/ui/PhotoRoom.tsx` |
| Meeting | `src/model/meeting.ts`, `src/ui/Meeting.tsx`, `meeting/ballpark.html` |
| Measurements and release | `src/model/client.ts` (Measurement), `src/model/release.ts` (field checks) |
| Clock service | `portal/src/clockDO.ts`, `clockCore.ts`, `apns.ts`, the device pairing and allow-list in `worker.ts` |
| Data access | `src/dropbox.ts` (the claude.ai connector) |
| Customer safety | `src/model/presentation.ts`, `src/model/customerSafe.ts` |

## Outcome

- **Findings:** MS-001 to MS-014 (ISSUE-REGISTER.md). Four are high:
  - **MS-001:** LiDAR values labelled measured.
  - **MS-002:** provenance and geometry lost on apply.
  - **MS-008:** Shop Clock never compiled.
  - **MS-010:** no native data path.
- **Release is safe today:** production release isn't fed by the importer; its field checks use values entered separately. That guarantee is written down as S4 and will be tested in M7.
- **Recommendations:**
  - one universal app on the Shop Clock bundle id;
  - a scoped portal field-sync service (R2 assets, append-only inbox, Mac-published snapshots);
  - Multipeer and AirDrop for nearby transfer;
  - a separate customer-safe Presenting projection.
- **Next package:** M1, once the owner approves M0 and decides D1 (bundle id). M1 needs a session on the owner's Mac.
