# Cabinet Studio Mobile: roadmap

A separate native Apple track, apart from desktop Phase 6. Every package is on its own `mobile/…` branch, committed locally, never merged or deployed without the owner's explicit approval. The architecture is in ARCHITECTURE.md, the shapes in DATA-CONTRACTS.md, the findings in ISSUE-REGISTER.md (MS-nnn), and the tests each package must pass in ACCEPTANCE-CRITERIA.md.

**Hardware assumed:** the owner's MacBook Air with Xcode, an active Apple Developer membership, a LiDAR iPhone, and an iPad without LiDAR (which must stay fully useful).

**Where work happens:**
- **Mac and devices:** Use the available Mac, Xcode, and simulators for independent builds and functional checks. Schedule physical acceptance only for relevant hardware and platform risks.
- **Portal changes:** they're made on a branch and tested locally (`wrangler dev`, the `check:*` suites). Deploying them is a separate approval.

## Testing and commissioning policy

Applies to all Cabinet Studio development, including mobile, desktop, integrations and backend work. This policy governs how the milestone checks below are executed.

- The development agent owns builds, integration, regression, functional testing and diagnostics. Use existing evidence for unchanged behavior and independently exercise changed behavior using Xcode, simulators, automated UI tests, device management and command-line checks wherever available.
- Involve the owner only for physical interactions that automation cannot perform, Apple authentication or device trust or authorization, business and usability decisions requiring owner judgment, or a confirmed technical limitation on a necessary test. Give the owner the exact remaining action and why it matters.
- Prepare builds, synthetic fixtures and evidence collection in advance. Combine hardware checks into one realistic workflow per milestone and target 10–15 minutes or less of owner time wherever practical. Reuse simulator results unless a specific hardware risk warrants repeating a check. Collect diagnostics directly and avoid asking the owner to shuttle fixtures, capture screenshots or document results as routine work.
- Record the scope and evidence of each result, including whether it was automated, directly observed, owner-reported or unverified. Carry forward noncritical gaps and keep working. Critical data integrity, security and production release requirements remain gates and need verified evidence.
- Use fictional data and isolated test environments. Preserve existing data, apps and credentials. Deployment and production merges require explicit authorization after applicable gates pass.

| Package | Goal | Depends on |
|---|---|---|
| M0 | Architecture, code review, roadmap (this) | — |
| M1 | Universal app foundation; Shop Clock commissioned on real devices | M0 approved |
| M2 | Multi-room, multi-floor property scanning | M1 |
| M3 | Sync and offline: field-sync service, queue, assets, nearby transfer | M1 (M2 for scan assets) |
| M4 | Native Meeting workspace on the iPad | M1, M3 (snapshots) |
| M5 | Measurements, photos, voice notes and annotations | M2, M4 |
| M6 | Presentations, selections and estimates; customer mode | M4 |
| M7 | Cabinet Studio integration on the Mac | M3, M5 |
| M8 | Device testing and Apple distribution | All |

## M0: architecture and code review

- **Deliverables:** the seven documents in `docs/mobile/`; findings MS-001 to MS-014.
- **Source changes:** none. No app, portal or backend code changes.
- **Acceptance:** ACCEPTANCE-CRITERIA §M0.
- **Testing:** none needed (documentation only). `git diff main --stat` shows only `docs/mobile/`.
- **Decisions for the owner:** D1 to D10 below.

## M1: universal app foundation and Shop Clock commissioning

- **Goal:** the existing Shop Clock compiles, signs, installs and runs on the owner's iPhone and iPad, unchanged in behavior, and becomes the shell of Cabinet Studio Mobile.
- **Dependencies:** M0 approved; D1 approved subject to a signed upgrade test; the Mac with Xcode and the developer team id.
- **Source changes:**
  - `ios/project.yml`:
    - display name "Cabinet Studio Mobile" (bundle ids kept, D1);
    - a `Config/*.xcconfig` for the server address, with the real value not committed (MS-007);
    - a `CabinetStudioMobile` scheme.
  - **The shell:** a tab or sidebar shell (Clock, Scan, Meeting, Field), with Scan and Meeting as placeholders. Capability detection in `Core/Capabilities.swift`.
  - **First-build fixes:** whatever the first compile needs (MS-008). Each is recorded.
  - **Unchanged:** the portal and `clockCore.ts` aren't touched.
- **Testing:**
  - `check:clock` (the existing Swift and TypeScript model check);
  - an Xcode build for the iPhone and iPad simulators;
  - a device session on both devices: pairing, clock in and out, offline queue and replay, widgets, Lock Screen controls, a Live Activity with Dynamic Island on the iPhone, Siri and Shortcuts, reminders, APNs push-to-start against a test job;
  - a check that capability detection hides Scan on the iPad.
- **Decisions:**
  - D1, the bundle id;
  - whether the iPad keeps the clock's full screen or a compact one;
  - the approved iOS and iPadOS 17 minimum (D9).

## M2: multi-room and multi-floor scanning

- **Goal:** scan a whole property room by room and floor by floor on the iPhone, keep the original data, and recover from interruptions.
- **Dependencies:** M1; D3 (scan retention).
- **Source changes:**
  - **The Scan module:** it absorbs `scanner/` (ScanFile writer kept for export).
  - **Multi-room capture:** one shared ARSession across rooms, combined with RoomPlan's `StructureBuilder` into a structure, and each room's CapturedRoom JSON saved. API details are confirmed on the device first: a spike at the start of M2, written up before building on it.
  - **Persistent ids:** the Property, Floor, Room and Capture records (DATA-CONTRACTS §1–2).
  - **Rescans and recovery:**
    - a selective rescan of one room (`supersedes`);
    - session events on tracking loss, relocalization and resume;
    - a manual placement and rotation tool for a room that didn't join the structure;
    - floors aligned by hand (elevation and offset), since RoomPlan doesn't relate floors.
  - **Plan views:** room and whole-floor plans, and a 3D review (USDZ in a SceneKit or RealityKit view). The iPad can review but not capture.
  - **Precision:** no rounding at capture (MS-009); ceiling minimum and maximum; RoomPlan objects kept as obstructions.
  - **Import:** existing ScanFile v1 and v2 files import as Captures (DATA-CONTRACTS §8).
- **Testing:**
  - unit tests: plan derivation from saved CapturedRoom fixtures (recorded on the device, then made fictional); v1 and v2 import; the approximation list never empty when something was approximated;
  - on the device: three rooms on two floors; one interrupted session; one rescan; a non-rectangular room.
- **Decisions:**
  - D3, retention;
  - whether CapturedRoomData (large) is kept or only CapturedRoom JSON;
  - the metric used to flag a poor capture.

## M3: sync and offline

- **Goal:** both devices and the Mac share the same customers, projects and meetings, offline first, with no admin credentials on a device.
- **Dependencies:** M1; D2 (the sync service) approved; deploying it is a separate approval.
- **Source changes:**
  - **Portal (branch only):**
    - the `field` token scope and the `mobile` pairing kind;
    - `/field/api/*` with an allow-list;
    - an R2 binding for assets, and a per-job Durable Object for snapshots and the inbox;
    - connector tools `field_publish`, `field_inbox` and `field_devices`;
    - limits and an audit log (ARCHITECTURE §5).
  - **App, the Sync module:**
    - an operation queue (ClockStore's pattern);
    - resumable hash-addressed asset upload;
    - conflict handling on `baseRev`;
    - Multipeer nearby transfer; `.csproperty` export and import by AirDrop or Files;
    - revocation wipes field data (MS-014).
  - **Shared model check:** `check:field` compares the Swift and TypeScript models, like `check:clock`.
- **Testing:**
  - **Portal:** unit tests on the field Durable Object; a `field` token refused on clock and admin methods and a `clock` token on field methods; a revoked token refused; idempotent opIds; stale `baseRev` returns a conflict; an interrupted upload resumes; a hash mismatch is refused.
  - **App:** an offline meeting synced later; a duplicate send is a no-op; a nearby transfer then a later upload with no duplicates; an AirDrop package round trip.
  - **Not deployed.** Testing is on `wrangler dev` until approved.
- **Decisions:**
  - D2, the service and R2;
  - per-device storage limits;
  - whether Dropbox also gets a copy of field assets (for the owner's existing folder habits).

## M4: native Meeting workspace (iPad)

- **Goal:** the meeting workspace on the iPad, from the same records the web Meeting uses.
- **Dependencies:** M1; M3 snapshots (or `.csproperty` files until M3 lands).
- **Source changes:**
  - **Meeting module:**
    - the customer and meeting list, with each meeting keyed by `meetingId` (MS-006);
    - notes split into private and customer-visible;
    - requirements; the site checklist (the same groups as `siteChecks`); utilities;
    - scans received from the iPhone, with room and property plans and 3D;
    - follow-ups; the summary (drafted in Cabinet Studio on the Mac; see D7).
  - **The Visit record:** extended as DATA-CONTRACTS §4. The web `meeting.ts` gains the optional fields and keeps working, with no renames.
  - **Shop Clock:** a compact clock on the iPad where useful.
- **Testing:**
  - the web Meeting still loads every existing visit (a fixture test in `src`);
  - the native app reads and writes the same Visit;
  - two meetings on one day stay separate;
  - a device walkthrough of the workflow's steps 1, 3, 4, 5, 8 and 9.
- **Decisions:**
  - D7, where meeting summaries are written;
  - which site-check groups the iPad shows first.

## M5: measurements, photos, voice notes and annotations

- **Goal:** field evidence with provenance.
- **Dependencies:** M2, M4.
- **Source changes:**
  - **The Field module:**
    - measurements by subject (tap a wall or opening on the plan), in the three standings (DATA-CONTRACTS §3), parsed as `parseMeasure` does;
    - photos tied to a room, with an optional plan position;
    - voice notes (audio, with an on-device transcript where available);
    - Apple Pencil sketches and markup on plans, photos and scans (PencilKit), each saved as an asset with its source;
    - utilities and obstructions placed from the scan.
  - **Supersession:** a new value supersedes an older one, never deletes it.
- **Testing:**
  - a LiDAR value can't be marked approved on the device;
  - a verified value records who, when, the tool and the subject;
  - unreadable text is flagged, never guessed;
  - markup assets keep their source asset id.
- **Decisions:**
  - whether a laser measurer is paired (Bluetooth; a later package if wanted);
  - whether voice transcripts are kept.

## M6: presentations, selections and estimates; customer mode

- **Goal:** an iPad that can be turned toward the customer.
- **Dependencies:** M4.
- **Source changes:**
  - **The Present module:**
    - the Presenting projection (ARCHITECTURE §7), with device-owner authentication to leave (D8);
    - selections with customer prices from the snapshot;
    - inspiration and the past-project portfolio (customer-safe assets only);
    - the preliminary budget as a range, its rules moved from `ballpark.html`, the rate card in Working only (MS-012);
    - bundled fonts, so it works offline.
  - **The Mac:** a shared customer-safe filter, used by the snapshot builder and tested alongside `presentation.ts` and `customerSafe.ts` (MS-013).
- **Testing:**
  - a filter test: a snapshot holding every private field yields a Presenting projection with none of them;
  - a UI test: no route from Presenting to Working without authentication;
  - a screenshot review of every Presenting screen with fictional data.
- **Decisions:**
  - D8, device-owner authentication;
  - whether the customer may take a copy (AirDrop of the presentation PDF).

## M7: Cabinet Studio integration (Mac)

- **Goal:** everything gathered in the field reaches the job in Cabinet Studio, traceably.
- **Dependencies:** M3, M5.
- **Source changes (`src/`):**
  - **The field inbox:** an inbox in the job (read through the `field_inbox` connector tool) and a merge screen: property and rooms, captures, measurements, visits, assets.
  - **Measurement standing:** a third standing in the room draft, LiDAR estimated, distinct from measured (MS-001).
  - **Captures linked:** a design room is linked to its capture, and the approximation list is stored in the job and shown where the room is used (MS-002).
  - **Measurement records:** `client.measurements` gains the Measurement provenance fields (optional, backward compatible).
  - **Release:** field checks are offered verified values and approve them, never LiDAR ones.
  - **Publishing:** `field_publish` builds the snapshot from the job.
- **Testing:**
  - existing project files load unchanged;
  - v2 scan import still works;
  - a scan alone can't satisfy a release check, and a verified value needs the owner's approval;
  - the merge is idempotent (twice gives the same job);
  - the full desktop suites at the integration gate.
- **Decisions:** whether inbox items merge automatically or each one is approved.

## M8: device testing and Apple distribution

- **Goal:** a build the owner can install and keep updated.
- **Dependencies:** all.
- **Source changes:**
  - app icons, launch screen, privacy manifest (`PrivacyInfo.xcprivacy`) and usage strings;
  - Xcode Cloud workflows (`ios/ci_scripts`);
  - Room Scan retired (D4), with its files still importable.
- **Testing:**
  - a full workflow rehearsal on both devices, with fictional data;
  - an offline day;
  - a lost-device revocation;
  - an update over an installed Shop Clock, keeping its pairing and timers;
  - accessibility (Dynamic Type, VoiceOver on the main paths).
- **Decisions:** D5 and D6 (the Apple ID and the distribution channel).

## Approved architecture decisions

| # | Decision | Approved direction |
|---|---|---|
| D1 | Bundle id for Cabinet Studio Mobile | Keep `com.cjccustomcarpentry.shopclock` subject to signed upgrade verification (MS-011) |
| D2 | Sync design | The portal field-sync service with `field` device tokens and R2 assets (MS-010) |
| D3 | How long scans and raw data are kept | Retain original and superseded captures |
| D4 | Retire CJC Room Scan | After replacement testing; its files remain importable |
| D5 | The Apple ID and team for signing | The owner's membership; record the team id in the xcconfig, not in source |
| D6 | Distribution | TestFlight initially; plan for unlisted App Store distribution |
| D7 | Meeting summaries | Drafted in Cabinet Studio (as now), shown on the iPad |
| D8 | Leaving Presenting | Require successful system device-owner authentication |
| D9 | Minimum iOS | 17 (both existing apps; RoomPlan multi-room) |
| D10 | Development boundaries | Separate mobile branches. Merges, deployment and live data changes require separate authorization. |

The M1 review adds MS-015 through MS-020 to the later work packages. M2 and M7 cover shared properties and rescan reconciliation. M3 covers project authorization, nearby device identity, and revocation. M2, M5 and M7 cover legacy measurement verification.
