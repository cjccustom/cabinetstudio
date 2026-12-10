# Cabinet Studio Mobile: acceptance criteria

Each package is accepted when every criterion holds and the evidence is recorded in PROGRESS.md.

- **Device criteria** need a session on the owner's Mac and devices, and say so.
- **Fictional data only** in tests, fixtures and screenshots.

## Standing criteria (every package)

- **S1. Data:** no credentials, private connector addresses, customer records or the owner's address in source, fixtures or review artifacts.
- **S2. Shop Clock unchanged:** the clock service stays authoritative. Its pairing, offline queue, daily reconciliation, widgets, Live Activities, Siri and Shortcuts and APNs behave as before; `check:clock` passes.
- **S3. Scoped credentials only:** no device holds `SHOP_KEY` or a Dropbox, QuickBooks or other administrative credential. Device tokens are scoped and revocable.
- **S4. Measurement standing:** a LiDAR value never satisfies a production release check.
- **S5. Original geometry:** never discarded; any approximation is recorded and shown.
- **S6. Compatibility:** existing scan files (ScanFile v1 and v2) and existing project files and visits still load.
- **S7. Process:** no merge, deploy or live backend change without the owner's explicit approval. Work is on a `mobile/…` branch.
- **S8. Selling prices:** pricing standards and selling prices are unchanged by mobile work.

## M0

1. The seven documents exist in `docs/mobile/`: roadmap, architecture, data contracts, acceptance criteria, issue register, current sprint, progress.
2. The existing code is reviewed (scanner, Shop Clock, importer, Meeting, ballpark, portal clock) and the findings registered, including the importer's measured and estimated ambiguity (MS-001).
3. The architecture covers:
   - the universal app and capability detection;
   - Shop Clock integration and the bundle id;
   - property scanning;
   - measurement standing;
   - the meeting workflow and the Visit extension;
   - sync options with a recommendation and the backend changes;
   - security;
   - customer mode.
4. Each of M1 to M8 has dependencies, acceptance criteria, source changes, testing and open decisions.
5. Only `docs/mobile/` changes against `main`.

## M1

1. **Builds:** the app builds in Xcode for iPhone and iPad (device and simulator) with no warnings treated as errors left open. Each first-build fix is recorded against MS-008.
2. **Installs over Shop Clock:** installed over an existing Shop Clock on the iPhone, it keeps its pairing (no new code) and its running timer.
3. **The clock on the devices:**
   - clock in, switch, break and out work online;
   - offline, queued actions replay once with their original times, and the portal shows no duplicates;
   - the Lock Screen widget and controls, the Live Activity and Dynamic Island, Siri ("clock in to …") and a Shortcut work;
   - APNs push-to-start starts an activity.
4. **Navigation and capabilities:** iPhone uses Clock and Workspace tabs. Regular-width iPad uses a module sidebar. Both run the Clock demo. Scan is absent wherever RoomPlan reports that capture is unavailable. Planned modules are clearly labeled.
5. **Server address:** Release reads a local build setting. Debug uses separate identifiers and runs the fictional Clock without network requests (MS-007).
6. **Independent review:** record build outcomes, simulator runs and screenshots if available. Keep device-only migration, widgets, permissions, notifications, and APNs open until verified on physical hardware.

## M1b · Device commissioning

- **Simulator access:** record a paired comparison of Codex-shell `simctl` and native Xcode/Device Hub. Distinguish runtime boot, build, installation, launch and an interactive app screen.
- **Debug signing:** confirm a valid Apple Development identity and matching development profiles for the demo app and widget. Verify the shared App Group and Keychain entitlements, the app’s development push entitlement, and both device registrations. Record asset changes only after owner authorization.
- **Physical iPhone and iPad:** install and launch the Debug demo on both. Confirm the iPhone compact layout and the iPad regular-width sidebar and compact layout. Scan should appear as planned on a RoomPlan-supported device and be absent on unsupported devices. Verify the demo banner and pair with `DEMO2026`.
- **Clock behavior:** on each device, verify project and activity selection, start/pause/resume/stop, simulated offline queue and recovery, and confirmation or reassignment of a fictional daily entry. Record each result separately.
- **System integration:** check the Home Screen widget and its refresh, the Lock Screen widget, local Live Activities, Dynamic Island on supporting iPhone hardware, and executing an App Intent from Shortcuts. Record hardware or OS exclusions separately.
- **Production gate:** retain the original installation and credential identifiers. Verify a signed in-place upgrade and queue replay against a separately authorized fictional service before considering a live connection. Test APNs with the matching signing lane only under separate authorization.

See [the commissioning report](M1B-COMMISSIONING.md) for observed outcomes, signing inventory, and the owner’s runbook.

## M1c · Physical-device installation

- **Provisioning:** reuse compatible Apple Development assets wherever possible. Verify the demo app and widget identifiers, their shared demo App Group and compatible Keychain access groups, the app’s development push entitlement, and both registered devices. Restrict new resources to Debug commissioning.
- **Installation evidence:** record the selected Debug scheme/configuration, successful signed installation, and the visible **Demo · fictional labor records** banner on each physical device. Confirm the device model and OS before recording a pass.
- **Physical runtime:** report the M1b checklist separately for iPhone and iPad, including both outcomes for LiDAR gating and supported widget, Live Activity and intent behavior. Record **Pass**, **Fail**, **Untested** or a specific hardware or OS exclusion for each check.
- **Daily reconciliation and iPad cold launch:** the owner confirmed iPhone reconciliation works (MS-024). Measure physical iPad cold-launch behavior for MS-023 and verify reconciliation on that device.

- **Lock Screen Live Activity (MS-025):** a running fictional timer should show the project, activity and elapsed time on the locked iPhone. Verify pause/resume, clock out and opening the activity picker individually while preserving Dynamic Island behavior. The owner confirmed the Lock Screen Live Activity works. MS-025 is resolved without a code change. Keep individual action coverage explicit when it has not been separately reported.
- **Remaining physical checks:** iPhone offline operation and recovery are untested. Physical iPad installation and acceptance remain open.

See [the M1c commissioning report](M1C-COMMISSIONING.md) for evidence and the owner handoff.

## M1d · Production Shop Clock commissioning

- **Physical acceptance:** owner reported 14 of 16 iPhone checks passed. Daily reconciliation, Dynamic Island, timer controls, project selection, activity switching, widgets and the Lock Screen Live Activity work. Physical iPhone offline recovery and physical iPad commissioning remain open. The iPad is deferred and does not block M1d preparation.
- **Simulated offline replay:** verify queued changes survive a relaunch, retain original operation IDs and timestamps, drain in timestamp order within the portal limit, and never duplicate acknowledged changes after a lost reply. Check that a rejected late operation leaves fictional server ledger data unchanged before approving production (MS-027).
- **Production connection:** verify approved hostname and preserved bundle, App Group and Keychain identity. Prove pairing, revocation, existing labor continuity, project and activity refresh, APNs lane and both device surfaces in an isolated environment before live activation. Keep live pairing, deployment and labor writes behind the owner’s separate authorization.
- **Internal TestFlight:** verify app record, distribution signing, required metadata and a local archive. Upload and add testers only after owner authorization. Record GitHub publication separately from local branch completion.

See [M1d commissioning](M1D-COMMISSIONING.md) for the evidence, safeguards and outstanding steps.

## M1e · Shop Clock integrity

- **MS-027 · Local fixture pass.** A rejected late operation leaves the complete ledger and receipts unchanged. A failed commit rolls back earlier writes, and an identical retry or partially committed batch can replay without duplicate time.
- **MS-028 · Local fixture pass.** A code can be used once even with concurrent requests, expires after 15 minutes, and is subject to failed-attempt limits. Revocation denies access and removes push destinations. Mock APNs can start one phone while updating another and ends the activity on clock-out.
- **Commissioning pending.** Test a signed Release upgrade and a fictional isolated HTTPS service, including queue preservation across re-pairing, reconciliation, and actual APNs and revocation on the matching Apple lane. Physical iPhone offline operation and recovery remain untested. Physical iPad installation and runtime verification remain deferred. Keep production deployment and activation behind owner approval.

See [M1e handoff](M1E-HANDOFF.md) for integration details and evidence.

## M1f · Isolated commissioning and cutover readiness

- **Local Workers runtime pass.** Verify SQLite transaction rollback and replay after restart, unchanged revision on duplicate replay, service behavior across re-pairing, rejected-event reconciliation, and clock responsiveness and revocation during delayed mock APNs delivery.
- **Physical signed Release pending.** On a clean test iPhone against an approved fictional HTTPS service, verify the in-place signed upgrade, offline relaunch and reconnection, queue retention across re-pairing, and the visible reconciliation workflow.
- **Real APNs pending.** Verify independent delivery and revocation across two eligible test devices on the matching Apple lane. Physical iPad verification remains deferred.
- **Cutover approval pending.** Verify queue and ledger continuity and rehearse rollback before the owner considers production activation.

See [M1f handoff](M1F-HANDOFF.md) for results, cutover gates and owner actions.

## M1g · Physical iPhone commissioning

- **Hosted fictional service pass.** Dedicated Cloudflare resources, remote APNs disabled, fictional catalog only, authenticated pairing and revocation, hosted timer operations, and replay without extra labor intervals were verified.
- **Physical signed Release pending.** Verify eligible local signing, a safe install or in-place test upgrade, normal online use and local Live Activity, offline relaunch, re-pairing with original queued IDs, rejected-event visibility and reconciliation against the authoritative ledger.
- **Deferred.** Remote APNs, a second test device, physical iPad and TestFlight. Production activation remains an explicit approval gate after the physical checks.

See [M1g handoff](M1G-HANDOFF.md) for evidence, current blockers, and cutover steps.

## M2

1. **Two-floor property:** a property of at least three rooms on two floors scans into one Property, with persistent room ids, room placement, and floors aligned by hand.
2. **Raw data kept:** each capture keeps its CapturedRoom JSON and USDZ, plus CapturedRoomData if D3 says so.
3. **Interruptions:** an interrupted session records its events and can be resumed or rescanned.
4. **Selective rescan:** a rescan of one room supersedes its capture and keeps the old one.
5. **Non-rectangular rooms:** they keep every wall in the plan, list their approximations, and are never shown as rectangles without saying so.
6. **Precision:** values are stored at full precision and rounded only for display. The ceiling keeps its minimum and maximum.
7. **Existing files:** ScanFile v1 and v2 files import as Captures, with approximations noted.
8. **Plans and review:** room, floor and 3D views open on both iPhone and iPad.

### M2-A · Phone-independent evidence

- Synthetic fixtures passed for native v1/v2 import, angled and inset walls, exact byte and coordinate retention, unassigned openings, estimated measurement standing, and separate review of legacy notes.
- Local archive fixtures passed for stable IDs, independent room history, append-only rescans, identical retry, interrupted-write recovery and damaged revision detection.
- Physical RoomPlan capture, camera tracking and resume, raw RoomPlan artifacts, floor alignment, field verification and room/3D review remain open.

See [M2-A handoff](M2A-HANDOFF.md) for the archive design and evidence.

### M2-B · Native import and review

- **Location and revision.** Create and explicitly select a property, floor and room. The catalog retains its stable IDs across restart and refuses mismatched membership. Select an imported revision independently of its location.
- **Legacy review.** Import v1/v2 JSON through Files. Preserve the original bytes and review supplied wall segments, unassigned openings, and entered measurement text. Show estimated status and retain incomplete plans as supplied.
- **Recovery.** Report an unreadable catalog or damaged revision. Offer the valid revision prefix and block new imports where recovery is required.
- Room Scans is available on devices without LiDAR for import and review. Physical capture and the existing M1g device gates remain separate.

See [M2-B handoff](M2B-HANDOFF.md) for evidence and remaining coverage.

### M2-C · Live capture preparation

- **Capture lifecycle.** After selecting a property, floor and room, a supported device must obtain camera permission and let the user start, finish or cancel. An interruption abandons the current attempt and presents a restart. Only an explicit save may publish a finished capture.
- **Captured revisions.** Both original serialized RoomPlan output and USDZ must exist before publication. The capture retains native transforms, curved geometry, parent links and estimated standing.
- **Compatibility.** Legacy import remains available without LiDAR. The focused suite covers the scanner-export URL and local archive. Device and system picker coverage is listed in the [M2-C handoff](M2C-HANDOFF.md).

## M3

1. **Token scopes:**
   - a `field` token reaches only `/field/api/*` methods on the allow-list, and only for jobs published to the field;
   - a `clock` token can't reach field methods;
   - neither reaches admin or connector tools.
2. **Revocation:** revoking a device refuses its next call and clears its field data.
3. **Sync:**
   - **Idempotence:** the same op twice is applied once.
   - **Conflicts:** a stale edit returns a conflict and overwrites nothing.
   - **Uploads:** they resume after interruption; a hash mismatch is refused; the same file uploaded twice is stored once.
4. **Offline:** a full meeting held in airplane mode syncs later, complete and in order.
5. **Nearby transfer:** iPhone to iPad works with no internet, and a later upload creates no duplicates.
6. **Packages:** a `.csproperty` package round-trips between the devices and imports on the Mac.
7. **Checks:** `check:field` passes (the Swift and TypeScript models agree).
8. **Deployment:** the portal changes are tested locally; nothing is deployed without approval.

## M4

1. **Customers and meetings:** the iPad opens a customer and a meeting from the snapshot. A meeting has a stable `meetingId`, and two meetings on one day stay separate.
2. **Scans:** scans sent from the iPhone appear in that meeting.
3. **Recording:** requirements, the site checklist, utilities, notes (private and customer-visible) and follow-ups are recorded and synced.
4. **The web Meeting:** it still loads every existing visit and shows the new fields it understands. Nothing is renamed or removed.

## M5

1. **Subjects:** a measurement is entered against a wall, opening, utility or item, parsed, and stored with standing, source, person, device and time.
2. **Standing:** a LiDAR value can't be marked approved on a device, and the portal refuses an `approval` from a device.
3. **Text:** unreadable text is flagged, never guessed.
4. **Supersession:** a newer value supersedes and keeps the older one.
5. **Assets:** photos, voice notes and Pencil markup are saved as assets with stable ids, a room, and their source.

## M6

1. **Presenting:** it shows no costs, labor, hours, margins, markups, rate card, private notes, other customers, admin settings or clock data. A test feeds it a snapshot containing all of them.
2. **Leaving Presenting:** it needs Face ID or the passcode (D8).
3. **Prices and budget:** selections show customer prices from the snapshot, and the preliminary budget shows a range.
4. **Offline:** it works offline, with bundled fonts.

## M7

1. **The inbox:** Cabinet Studio shows the field inbox for a job and merges it. The merge is idempotent, and each merged item keeps its origin.
2. **Imported scans:** they show as LiDAR estimated, not measured (MS-001). The design room links to its capture and keeps the approximation list (MS-002).
3. **Release:** release field checks accept only values the owner approves, offered from verified measurements. A scan alone can never satisfy one, and a test proves it.
4. **Compatibility and pricing:** existing projects, visits and scan files load unchanged. Selling prices of the benchmarks are identical.
5. **Suites:** the full desktop suites pass at the integration gate.

## M8

1. **Rehearsal:** the workflow (iPad opens the meeting → iPhone scans → transfer → review → requirements and photos → verified dimensions → designs and budgets → complete and follow-ups → on the Mac) runs end to end on the owner's devices with fictional data, including one offline stretch.
2. **Distribution:** a TestFlight build installs over Shop Clock, keeping its pairing.
3. **App Store requirements:** the privacy manifest and usage strings are complete. Accessibility passes on the main paths.
4. **Lost device:** the device can be revoked and wiped as documented.


## Cross-package findings from M1 review

- **MS-015 and MS-016 (M2, M3, M7):** two projects share a property's scan data, link independently to exact revisions, and can retain distinct room selections. A rescan preserves prior geometry references and flags ambiguous or missing matches for review.
- **MS-017 and MS-018 (M3):** a stolen hash and an unverified peer both fail to obtain customer data. An authorized nearby transfer verifies both devices, the selected project and encrypted transport.
- **MS-019 (M3, M8):** a revoked credential cannot access the server. A device kept offline may retain its copy. Recovery documentation states that limit.
- **MS-020 (M2, M5, M7):** parseable legacy text without sufficient provenance enters verification review. Only a separately verified measurement can advance toward release approval.

## M3-D.2B · Isolated integration

- **Verified with synthetic data.** Producer-format outbox to issued CSX, exact issued document bytes, dated visit return, explicit desktop review approval and replay protection.
- **Verified at persistence and validation level.** iPad-targeted scan inbox requires the exact issued base and approval, retains two checksum-verified scan pairs under authoritative room IDs and reopens its local inventory. The iPad Files route and Quick Look runtime await simulator/device evidence.
- **Verified with local assets.** JPEG and PNG bytes retained through return. PDF vector quality, original camera/HEIC capture, cross-device drafts, shared-coordinate merge and production sender authentication remain open.

## M3-D.3 · Desktop workspace and scan transfer

- **Verified independently.** Desktop engine can generate and retain identities, export a project without an export map, and approve an exact verified return. Competing mobile imports produce one approval. Scan export keeps its draft open.
- **Verified independently.** A rotated/cropped synthetic PDF retains its displayed page size and searchable text with the working-copy overlay. Issued files remain separate.
- **Pending.** Full native UI run, iPad share/picker and derived model runtime, native HEIC import, continuous AR capture alignment and full-resolution camera acquisition.

## M3-D.4 · Continuous scans and recoverable identities

- **Verified independently.** The continuity state refuses stale frames and tracking loss. Untagged or unverified declarations do not qualify for grouping. Combined projection preserves relative spacing.
- **Verified independently.** A local duplicate workspace cannot issue or recover over the original. Issued history recovers identity. Renaming or moving a room preserves its ID and resolves historical scans and pinned drafts.
- **Pending native evidence.** Continuous multi-floor LiDAR tracking, AirDrop/Files routing, combined native model rendering, and camera resolution on hardware remain unverified.

## M3-D.5 · Integration verification

- **Verified independently.** Delegate-fence invalidation and floor grouping policy, estimated opening and dimension geometry, byte-exact transferred scan attachments from iPhone through one iPad return to desktop approval, and stale workspace rejection.
- **Verified locally.** Build 3 compiles, links and verifies as a signed development bundle for iPhone and iPad. No physical app was replaced.
- **Outstanding native acceptance.** Actual RoomPlan delegate behavior, interruption recovery, AirDrop, combined rendering and fresh camera use. Surveyed cross-floor alignment and production identity are separate gates.

## M3-D.11 · Consolidated Build 5 hardware gates

- **Accepted for the sampled records.** Build 5 installed in place on both devices. The owner confirmed direct launch, Projects navigation and a previous fictional record on each device.
- **Verified on the isolated fixture.** Durable Mac enrollments survived resumption. Finder delivered distinct, expiring mobile invitations by AirDrop. Owner-authenticated publication generated a valid signed receipt matching the exact issued CSX at feed sequence 1.
- **Pending physical evidence.** Mobile enrollment and synchronized project intake, verified continuous two-room RoomPlan capture and delegate ownership, iPad scan intake and sync following relaunch, and approval of one exact desktop visit return. Build 5 remains the signed candidate pending the hardware gate.


## Scan-to-design · Field review and exact-revision application

- **Verified independently.** Native RoomPlan codec round trips for fictional rectangular and curved captures, including missing root IDs, exact source checksums and preserved reference geometry. The alignment prototype keeps independent floor plans separate and rejects conflicting anchors.
- **Verified independently.** Manual and verified observation persistence, Swift-to-Node CSX approval, explicit conflict choices, deterministic apply and undo, preserved cabinet records, and blocked modeled cabinet displacement and collisions. Capture fit tolerances are excluded from field and release decisions.
- **Pending.** Simulator interaction with the new form, desktop workspace wiring, full W3 layout and release validation, additional native wire versions, surveyed geometry and the existing Build 5 physical acceptance workflow.
