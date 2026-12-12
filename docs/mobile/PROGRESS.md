# Cabinet Studio Mobile: progress log

Newest last. Each entry gives the last safe commit, changed files, tests run and the next action. Desktop progress is kept separately on the desktop branches (`docs/development/PROGRESS.md` there; it isn't on `main`).

## 2026-11-30: M0, architecture and development roadmap

- **Branch:** `mobile/m0-architecture`, from `main` 1f2f6b1.
- **Pushed, merged, deployed:** none. GitHub is restricted and wasn't retried; work is committed locally.
- **Last safe commit:** the M0 docs commit on this branch (the only commit).
- **Changed files:** `docs/mobile/` only (all new):
  - MOBILE-ROADMAP.md, ARCHITECTURE.md, DATA-CONTRACTS.md;
  - ACCEPTANCE-CRITERIA.md, ISSUE-REGISTER.md, CURRENT-SPRINT.md, PROGRESS.md.
- **Tests:**
  - none needed: documentation only, no source changes;
  - checked that `git diff --stat main` lists only `docs/mobile/`;
  - checked that the documents contain no live host, credential or personal address.
- **Not verified:** the RoomPlan multi-room API details (StructureBuilder, Codable CapturedRoom) are taken from Apple's iOS 17 documentation as known. M2 starts with a device spike to confirm them.
- **Owner decisions:**
  - D1 to D10 (MOBILE-ROADMAP.md), above all D1 (keep the Shop Clock bundle id) and D2 (the field-sync service);
  - D10: the M0 message was cut off at "Development boundaries: Work on a dedicated mobile development branch". The earlier boundaries were applied.
- **Next action:** the owner reviews M0. Then M1 (universal foundation and Shop Clock commissioning), which needs a session on the owner's Mac with Xcode.

## M1 universal foundation and commissioning · November 29 local session

- **Branch and baseline:** `mobile/m1-foundation` created at `67eef860ded1704d383afb6e226714fc9fa0fda5` after verifying the M0 delivery bundle. The checkout is an independent clone.
- **Implementation:** adaptive SwiftUI shell, RoomPlan capability gating, module availability, local Debug clock, local Release hostname configuration, original Release identity, and Xcode compiler fixes. The portal contract and desktop application are unchanged.
- **Build verification:** XcodeGen 2.49.0 generated the project. Xcode 27.1 and SDK 27.1 built and linked the ShopClock app and ShopClockWidgets extension for arm64 Simulator Debug, arm64 iOS Debug, and arm64 iOS Release. The final builds used no code signing and emitted no compiler or project validation warnings.
- **First-build fixes (MS-008):** caught errors from the Core Location event stream in its nonthrowing task, imported AppIntents for ShortcutsLink, scoped synchronous lock operations away from async call sites, and declared iPad orientations. The nested macro sandbox was unavailable in the agent shell, so the verification builds used a command-local Swift compiler setting.
- **Regression:** all 92 existing Clock contract checks and 11 native smoke assertions passed. Browser Clock regression could not start Chromium because the macOS session denied Mach port registration. The unchanged npm lockfile failed `npm ci` on its existing local `xatlas-web` dependency; verification installed dependencies with `npm install --no-package-lock`.
- **Runtime acceptance:** iPhone and iPad simulator launch was blocked by CoreSimulator service access. Screenshots, runtime navigation, and hardware capability checks are pending. Physical devices, signing, app upgrade continuity, widgets, Siri, system controls, and APNs remain pending.
- **Review:** MS-015 through MS-020 are documented for later work. Owner steps are in [ios/README.md](../../ios/README.md). Changes are local for independent review.

## M1b · Device commissioning · November 29, 2026 Eastern

- Confirmed application baseline `b33cc6592241b574eb9a54184c01df7395661f79`. The independently accepted M1 builds remain the source baseline.
- Native Xcode and Device Hub provided simulator access while the Codex-shell CoreSimulator CLI still failed on service connection and log permissions. The iPhone demo launched and exercised fictional pairing, navigation, selection, timer transitions and offline recovery. The iPad simulator booted and installed the app, but the app window remained white. The iPhone daily view displayed entries, while confirm and assign remained unverified. See the commissioning report for the exact interaction outcomes and pending checks.
- Recorded the Debug identifiers, signing prerequisites, the existing-assets inspection and the owner-assisted installation procedure. No signing assets or Apple Developer resources were created or modified.
- Updated acceptance criteria and MS-008 and MS-021 through MS-024. App source, desktop branches and production configuration were untouched. The next owner step is to establish matching Debug signing and run the physical-device acceptance checklist.

## M1c · Physical-device installation · November 29, 2026 Eastern

- Verified application baseline `b33cc6592241b574eb9a54184c01df7395661f79` and M1b documentation checkpoint `fe626fa9d3438bfce630c4c81fbfd350b7a5d9c3`.
- Xcode showed the saved developer team with an Admin role and a certificate record. The shell found zero valid local code-signing identities. Device Hub listed the physical iPhone 15 Pro but its connection timed out. The physical iPad did not appear. No signed install or physical runtime test was performed.
- On the unchanged demo, the iPad simulator eventually rendered the regular-width sidebar and pairing form with Scan absent. The iPhone simulator showed the local timer Live Activity in Dynamic Island. MS-023 physical cold launch and MS-024 reconciliation remain open. No app defect was confirmed for a source change.
- Recorded the owner connection and trust handoff. See [the M1c commissioning report](M1C-COMMISSIONING.md). Application source and production resources were untouched.

### M1c follow-up · Physical iPhone

- USB restored iPhone access. Native Xcode completed the Debug build and signed installation and reported ShopClock running on the physical iPhone 15 Pro.
- Selected automatic signing for the two Debug targets in the generated project. Release settings remained untouched. Both products have a blank portal hostname and demo mode.
- Device Hub screen sharing was unavailable for the phone’s iOS version. Banner and runtime interaction evidence is pending. The physical iPad remained unavailable. No application source changed.

### M1c owner acceptance and Lock Screen retest

- The owner reported 13 of 16 checks passed on the signed iPhone 15 Pro demo, including daily reconciliation, Dynamic Island timer, widget availability and LiDAR capability detection. Marked MS-024 as not reproduced on the physical iPhone. Offline operation and recovery were untested.
- Registered MS-025 for the initially missing Lock Screen card despite enabled permissions. The unchanged build rendered its Lock Screen view on the iOS 27.0 simulator, and the owner then confirmed it works on the installed iPhone build. No root cause was isolated. No app code, signing or installation changed during this investigation.

## M1d · Production Shop Clock commissioning · November 29, 2026 Eastern

- Owner reported 14 of 16 physical iPhone checks passed. Closed MS-025 without source changes and retained MS-024 as not reproduced on physical iPhone. The owner deferred physical iPad installation. Physical iPhone offline testing remains open.
- Verified authenticated GitHub read access. Push permission was unavailable. No remote mobile refs were present. The reviewed M0 commit is preserved through the imported bundle ref and the ancestry of the dedicated mobile branch.
- Recovered and drained three fictional timer changes across a simulator force-quit. Targeted tests verified event identity, ordering, constrained batch size, and retention after transport failure. Confirmed an authoritative API replay issue in an in-memory fixture. Production activation remains gated on its correction.
- Prepared local Release configuration and TestFlight checks with the portal disabled. Details and evidence are in [M1d commissioning](M1D-COMMISSIONING.md).

## M1e · Shop Clock integrity · November 30, 2026 Eastern

- Started from the reviewed M1d checkpoint on `mobile/m1e-clock-integrity`. Compared the shared clock backend and its route calls with the current desktop branch.
- Corrected MS-027 and MS-028 in the existing Shop Clock service. Strict portal type checking and all 114 clock checks passed using synthetic storage and mock push delivery.
- Physical iPhone offline testing, the isolated service trial, signed release checks and actual APNs verification remain open. Physical iPad commissioning remains deferred. See [M1e handoff](M1E-HANDOFF.md).

## M1f · Isolated commissioning · November 30, 2026 Eastern

- Local Workers verification passed for SQLite rollback, replay after restart, re-pairing at the API level, and rejected-event reconciliation using fictional entries.
- Confirmed and fixed MS-029. Device revocation and clock operations completed during delayed mock APNs delivery. Verified both shared backend commits apply cleanly to the current desktop snapshot.
- Signed upgrade, iPhone offline verification, isolated HTTPS and Apple push delivery require the resources listed in the [M1f handoff](M1F-HANDOFF.md). Physical iPad commissioning remains deferred.

## M1g · Physical iPhone commissioning · November 30, 2026 Eastern

- Provisioned the dedicated fictional HTTPS Worker and verified hosted pairing, revocation, online timer operations and duplicate-free replay with remote APNs off.
- Release signing reached provisioning and stopped at the Apple Account and missing profiles. Native Device Hub recognized the phone but cannot mirror its current iOS version. No physical check or upgrade was completed. See the [M1g handoff](M1G-HANDOFF.md).

## M2-A · LiDAR foundations · November 30, 2026 Eastern

- Preserved the M1g commissioning gate separately and started a phone-independent branch from its recorded checkpoint.
- Added a native legacy scan parser and local immutable revisions with recovery and provenance. Fictional geometry and recovery fixtures and the iOS 17 arm64 type check passed. See the [M2-A handoff](M2A-HANDOFF.md).

## M2-B · Native scan import and review · November 30, 2026 Eastern

- Added phone-independent Room Scans navigation, a persistent location catalog and legacy file import and plan review using the M2-A archive.
- Focused scanner-export, location-guard and geometry fixtures passed. A simulator build passed. See the [M2-B handoff](M2B-HANDOFF.md) for runtime coverage and the remaining Files picker check.

## M2-C · RoomPlan capture preparation · November 30, 2026 Eastern

- Added capability and permission gating, one-attempt capture lifecycle, and explicit room-scoped saving of estimated RoomPlan geometry with separate original JSON and USDZ.
- Synthetic capture, lifecycle, archive and legacy URL import tests passed. Simulator and device-SDK coverage is in the [M2-C handoff](M2C-HANDOFF.md). Physical Shop Clock tests remain paused.

## M3-D.2A · Physical commissioning preparation · December 1, 2026 Eastern

- Prepared a development-signed universal Cabinet Studio Lab build under its isolated identifier and generated fictional issued revisions for two-room capture and revision-binding checks.
- Pinned active meetings to exact issued revision fingerprints. Added focused local evidence and tracked amendments, PDF quality and original photo preservation separately.
- Physical installations and observed hardware results await owner approval. See [M3-D.2A commissioning](M3D2A-DEVICE-COMMISSIONING.md).

## M3-D.2B · Isolated desktop/mobile integration · December 8, 2026 Eastern

- Branch `mobile/m3d2b-desktop-exchange` from accepted `2798ec1`. The existing desktop consultation producer connects to CSX through its checksum manifest and an authoritative identity map. Return review uses the exact issued file and the existing explicit local approval workflow.
- Native Lab scan intake previews and approves iPhone returns by project, property, floor and room. Original files and visit provenance are retained in a separate project inbox. Imported JPEG and PNG originals are retained within existing exchange limits.
- Targeted Node, Swift and Lab simulator build verification completed independently. Simulator runtime and new physical runtime are still unverified. See the [handoff and test evidence](M3D2B-DESKTOP-INTEGRATION.md).

## M3-D.3 · Desktop workspace and scan-only transfer · December 8, 2026 Eastern

- Added a standalone macOS export and return-review window, backed by a persistent location catalog and the existing approval adapter. Exact issues are retained and recovered from the workspace by fingerprint.
- Added scan-only iPhone export and iPad import approval, with a project-scoped filesystem lock. Added declared shared-coordinate eligibility and a separate native derived preview, plus PDF ink overlay and HEIC/HEIF original support.
- Ran the [targeted independent checks](M3D3-EXCHANGE-WORKSPACE.md). The next checkpoint is native UI verification and proven shared-session capture. No owner handoff or physical testing was required.

## M3-D.4 · Continuous RoomPlan and workspace identity · December 8, 2026 Eastern

- Lab implements a continuous native AR origin for per-property multi-floor capture, persistent provenance, combined floor outlines and derived 3D review. Receiving Lab routes opened scan packages directly into explicit approval.
- Exchange Desk protects local workspace ownership, recovers from verified issued archives, and preserves previous room tuples on relocation. The camera path keeps the full delivered image dimensions and marked PDF copies retain external URI links.
- See [the handoff](M3D4-CONTINUOUS-ROOMPLAN.md) for targeted independent test results and remaining hardware verification.

## M3-D.5 · Integration verification and signed Lab · December 8, 2026 Eastern

- Hardened RoomPlan tracking eligibility and added estimated opening and dimension presentation with explicit floor separation. Closed the synthetic workflow in one iPad visit return carrying approved iPhone capture originals.
- Protected Exchange Desk against stale archive recovery. Completed the [authenticated sync design](AUTHENTICATED-CONSULTATION-SYNC.md) without service changes.
- Built and verified local development build 3. See the [handoff](M3D5-INTEGRATION-VERIFICATION.md) for independent evidence and the single future hardware acceptance workflow.

## M3-D.6 · Device commissioning checkpoint · December 8, 2026 Eastern

- Updated Lab Build 3 in place on the physical iPhone and iPad using Device Hub. Device screen mirroring was unavailable. One fictional hardware walkthrough is outstanding.
- Reproduced and fixed a cross-issue approval blocker in source. The regression covers unchanged bytes, exact issue approval, preserved revision history and same-issue replay rejection. The installed reviewed Build 3 remains the commissioning artifact.
- See the [commissioning checkpoint](M3D6-DEVICE-COMMISSIONING.md). Hardware acceptance gates the consolidated baseline and authenticated synchronization implementation.

## M3-D.7 · Authenticated sync lab and signed Build 4 · December 8, 2026 Eastern

- Built and verified signed Lab Build 4 with the cross-issue approval fix. Kept installed Build 3 in place for the remaining one-session native RoomPlan check.
- Implemented the isolated, in-process authenticated return workflow and verified it with Node and Swift proof tests. See the [handoff](M3D7-SYNC-LAB-HANDOFF.md) for results and the pending hardware evidence.

## M3-D.8 · Durable authenticated synchronization lab · December 9, 2026 Eastern

- Added SQLite-backed resumable staging, approval transactions, scoped replay protection, expiring credentials and resource limits. Issued projects, scan transfers and visit returns publish signed ordered feed entries.
- Verified process kills, lost acknowledgments, cross-process races, access controls, quotas and Swift/desktop interoperability. See the [handoff and test evidence](M3D8-DURABLE-SYNC-HANDOFF.md). RoomPlan hardware acceptance is tracked separately.

## M3-D.9 · Isolated network synchronization · December 9, 2026 Eastern

- Added a localhost TLS transport, scoped enrollment and exact reviewer access, persistent Swift and JavaScript queues/cursors, terminal candidate retention and verified local snapshots.
- Independently verified real TLS interoperability, restart and receipt recovery, scoped review, limits and backup/restore. See the [handoff](M3D9-NETWORK-SYNC-HANDOFF.md). RoomPlan hardware acceptance remains separate.

## M3-D.10 · App-integrated synchronization · December 9, 2026 Eastern

- Added compact sync controls in Cabinet Studio Lab and Exchange Desk with separate work and owner-review enrollment, persistent queues, verified feed import and manual CSX fallback.
- Verified native builds, shared Swift client interoperability over TLS, idempotent scan intake, terminal quota recovery and rollback protection. See the [handoff](M3D10-APP-SYNC-HANDOFF.md) for the fictional commissioning setup, exact verification scope and remaining hardware gates.

## M3-D.11 · Signed consolidation and commissioning · December 9, 2026 Eastern

- Prepared signed Lab Build 5 and Exchange Desk 0.2 with multi-project sync, larger bounded transfers, same-key credential recovery and authenticated owner review.
- Verified interrupted authority recovery and a fictional four-enrollment Mac/iPhone/iPad-role round trip. See the [handoff and consolidated hardware workflow](M3D11-COMMISSIONING-HANDOFF.md).

## MS-034 · Build 5 launch investigation · December 9, 2026 Eastern

- Reproduced the Device Hub presentation failure with a static label that bypassed Lab startup. The original iPad process and the label control both rendered after returning to the foreground.
- The fixture-independent cold-launch regression passed in native Xcode on iPhone and iPad, including navigation and a process restart. The existing signed Build 5 passed signature verification and remains staged. See the [diagnostic handoff](MS034-LAUNCH-HANDOFF.md) for evidence, the W9 boundary and the pending combined hardware session.

## M3-D.11 · Build 5 physical checkpoint · December 9, 2026 Eastern

- Updated the iPhone Lab in place first. The owner verified Projects, navigation and a saved fictional record. Updated the iPad in place after that check. Device Hub received a security denial for its iPad launch request. The owner then opened Projects and a saved fictional record directly on the iPad.
- Verified the signed artifact and iPad profile registration. Opened exact fictional Workspace 1 in the signed desktop application, verified pinned TLS on the isolated LAN, enrolled the Mac work key, and queued the fictional issue. Mac owner unlock and separate review enrollment succeeded. The exact issue reached the publication prompt. Publication and device enrollment remain pending, and the isolated listener was stopped with its checkpoint retained. The [remaining hardware gates](M3D11-PHYSICAL-COMMISSIONING.md) and [W9 exchange requirements](W9-SCAN-TO-DESIGN-REQUIREMENTS.md) are recorded.

## M3-D.11 · Fixture resumption and scan-to-design planning · December 9, 2026 Eastern

- Resumed the existing isolated fixture with its Mac enrollments intact. Finder confirmed delivery of both expiring mobile invitation files, and owner-authenticated publication produced a verified project receipt at feed sequence 1. The receipt digest matched the original issued CSX. See the [physical checkpoint](M3D11-PHYSICAL-COMMISSIONING.md) for actual hardware outcomes and the remaining workflow.
- Documented [pinned-trust QR enrollment](QR-DEVICE-ENROLLMENT-EVALUATION.md) and [scan-to-design architecture](SCAN-TO-DESIGN-ARCHITECTURE.md). Refreshed the W9 integration boundary against Claude’s W2 revision and kept geometry editing separate from manual CSX reference review.

## Scan-to-design foundation · December 9, 2026 Eastern

- Added a standalone, read-only RoomPlan converter and exact-revision rectangular-room proposal engine. It keeps irregular geometry and original scan digests, computes desktop-coordinate dimensions and opening offsets, and retains manual and independently verified observations alongside estimated scan values.
- Six targeted synthetic tests passed, including existing CSX approval and unchanged archived bytes. W9 still provides the modular reference and exchange boundary. Physical commissioning remains a separate acceptance gate.


## Scan-to-design field review · December 9, 2026 Eastern

- Apple’s Mac Catalyst RoomPlan encoder exposed the missing-root-ID case. The standalone adapter now reads that native shape, preserves native curve and floor records, and groups only exact verified floor references.
- Added structured mobile field observations and a desktop comparison, conflict resolution and deterministic apply/undo prototype against W3. Application blocks cabinet displacement and modeled collisions, and it uses only explicitly selected verified dimensions. See the [handoff](SCAN-TO-DESIGN-FIELD-REVIEW.md) for evidence and physical gates.


## Saved-scan handoff · December 11, 2026 Eastern

- Replaced the two-step export/share flow with one visible project action. The handoff preserves saved captures, keeps the recorded revision and uses the existing CSX receiver.
- The host test accepted the original bytes through the iPad-side inbox and Mac review, with exact revision binding and cleanup checks. The [handoff notes](SAVED-SCAN-HANDOFF.md) record the streamlined hardware session and the pending on-device evidence.
