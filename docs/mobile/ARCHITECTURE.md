# Cabinet Studio Mobile: architecture

Status: M0 proposal (2026-11-30), for the owner's review. Nothing here is built or deployed yet. This is a separate track from desktop Phase 6, on branch `mobile/m0-architecture` from `main` (1f2f6b1, the deployed baseline).

## 1. What it is

**Cabinet Studio Mobile** is one universal iPhone and iPad app. It grows out of the native Shop Clock app (`ios/`) and absorbs CJC Room Scan (`scanner/`). It works with the same customers, projects and meetings as Cabinet Studio on the Mac, and the Mac stays the place where designs, prices and production releases are decided.

| Device | Main jobs |
|---|---|
| iPhone (LiDAR) | Room and property scanning; site photos, voice notes, field measurements, utilities and obstructions; Shop Clock with its widgets, Live Activities, Dynamic Island, Siri and Shortcuts |
| iPad (no LiDAR) | The customer meeting workspace: scans received from the iPhone, floor plans, Pencil sketches and markup, requirements, site checklist, measurements, selections, inspiration, portfolio, preliminary budget, presentations, summary and follow-ups; Shop Clock where useful |

**Capability, not model, decides what shows.** The app checks at runtime and never branches on a model name:

| Capability | Check | Without it |
|---|---|---|
| LiDAR room capture | `RoomCaptureSession.isSupported` | Scanning is hidden. Scans from another device can still be reviewed, measured and annotated |
| Scene mesh | `ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)` | No mesh preview |
| Pencil | PencilKit (any iPad; finger on iPhone) | Finger drawing |
| Live Activities | `ActivityAuthorizationInfo().areActivitiesEnabled` | The clock still works; there's no Lock Screen activity |
| Camera, microphone, location | Asked when first used | That feature explains it is off |
| Size class and idiom | Size class first, then idiom | Layout follows the size class, so an iPad in Split View gets the compact layout |

## 2. What exists and is reused

| Existing | State (M0 review) | In Mobile |
|---|---|---|
| `ios/` Shop Clock (SwiftUI app; widget extension; Live Activity; App Intents and Shortcuts; reminders; `ClockStore` with a Keychain token, an App Group state and an offline queue) | Complete in source. **Never compiled on a Mac** (written on Linux, syntax-checked); its models are verified against the portal (`check:clock`) | The foundation: its project becomes the universal app. `ClockStore`, the intents, widgets and Live Activity are kept as they are. MS-008 |
| `scanner/` CJC Room Scan (SwiftPM app: RoomPlan capture, ScanFile v2: walls, openings, corners, typed site measurements; exports .json and .usdz) | Works as a single-room tool | Its capture and export code becomes the Scan module. ScanFile v1 and v2 stay importable for good (see DATA-CONTRACTS) |
| `src/model/roomScan.ts` (the importer: scan to a rectangular room draft) | Works. It loses provenance and original geometry, and calls LiDAR figures "measured" (MS-001, MS-002) | Kept as the v1/v2 path. A property-aware importer is added in M7 |
| `src/model/meeting.ts` and `src/ui/Meeting.tsx` (Visit: notes, site checks, utilities, sketches as Dropbox paths, selections, summary) | Works on the iPad in Safari, through claude.ai | The Visit record is **extended** (DATA-CONTRACTS §4), not replaced. The web Meeting keeps working |
| `meeting/ballpark.html` (preliminary budget from the rate card) | Standalone page | Its rules move into the iPad's estimate view. The rate card is private (see §7) |
| Portal (Cloudflare Worker, KV, the Shop Clock Durable Object, APNs, Dropbox for photos) | Live | Gains a scoped field-sync service in M3, designed here and not deployed |
| Customers, project ids, schedules, selections, field measurements | In each job's design file (Dropbox) and on the portal | The app reads them through the sync service, never with the shop's admin key |

## 3. Bundle, signing and Shop Clock continuity

**Approved, pending signed upgrade verification:** keep the existing bundle id `com.cjccustomcarpentry.shopclock` for Cabinet Studio Mobile, for the signed Release build (MS-011). The installed name is Cabinet Studio Mobile. The retained identity is intended to preserve:
- the App Group `group.com.cjccustomcarpentry.shopclock`;
- the shared Keychain group, so the device token in it survives the update and no re-pairing is needed;
- the APNs topic the portal pushes Live Activities to (`APNS_TOPIC`);
- the widget extension id (`.widgets`);
- the Shortcuts users have built;
- the TestFlight and App Store record, if one exists.

**The alternative** is a new bundle id. It would mean re-pairing, a new App Group, new APNs topic secrets and new widgets, with nothing gained.

**CJC Room Scan** (`com.cjccustomcarpentry.roomscan`) stays installable until its replacement passes testing. Its files remain importable after retirement.

**The timer infrastructure isn't replaced.** The portal's Shop Clock Durable Object remains the single source of truth for time. The app keeps sending `sync` with an opId and the time each action happened, exactly as now. What changes:
- **Navigation:** Clock and Workspace tabs in compact widths, and a module sidebar in regular widths. The Scan module is listed only when RoomPlan reports device support. Planned modules have availability screens.
- **Pairing:** pairing stays, and the same device credential gains no new powers (§5).

## 4. Modules

```
CabinetStudioMobile (app target, universal)
├── Clock        ← ios/ShopClock/App + Shared (existing timer and client)
├── Scan         ← scanner/ capture + new Property capture (M2)
├── Meeting      ← native workspace (M4), the Visit record extended
├── Fieldwork    ← measurements, photos, voice notes, annotations (M5)
├── Present      ← customer presentations, selections, estimates (M6)
├── Sync         ← records, assets, queue, transfer (M3)
└── Core         ← models (DATA-CONTRACTS), capabilities, privacy filter
CabinetStudioWidgets (extension) ← ios/ShopClock/Widgets (unchanged)
```

- **Swift and SwiftUI.** iOS 17 is the minimum, matching both existing apps and RoomPlan's multi-room APIs.
- **Project definition:** XcodeGen (`project.yml`), as `ios/` already does. Xcode Cloud for TestFlight (`ios/ci_scripts`).
- **On device:** SwiftData or SQLite for records; files in the app container for assets; the Keychain for credentials.

## 5. Synchronization and offline

### The problem

On the Mac, Cabinet Studio reaches each job's design file in Dropbox through claude.ai's Dropbox connector (`src/dropbox.ts`). A native app can't use that connector. Giving the phone the shop's `SHOP_KEY`, or a Dropbox token for the whole account, would put administrative credentials on a mobile device, which is ruled out (MS-010).

### Approved M3 design: a scoped field-sync service on the portal

| Layer | What | Why |
|---|---|---|
| Device credential | Pairing as for Shop Clock (a one-time code from Cabinet Studio), producing a token with **scopes**: `clock` (today's allow-list) and `field` (new). Stored hashed, revocable per device, with a last-seen time | The Shop Clock boundary is unchanged. A `field` token can reach only the projects shared to the field, never QuickBooks, money, the connector or other customers' files |
| Project snapshots (down) | Cabinet Studio publishes a **field snapshot** of a job when the owner chooses: customer, project id and code, property, rooms, visits, selections offered, the field-safe parts of the estimate, and the customer-safe parts of a presentation | The phone and iPad get what they need for the meeting and never the whole design file, costs or labor. The Mac decides what leaves |
| Field records (up) | An **append-only inbox** per job: visits, measurements, scans, photos, notes and annotations, each with a stable id and a revision | Nothing on the device overwrites the design. The Mac merges the inbox into the job (M7), and every item stays traceable |
| Assets | Scans (raw RoomPlan data, CapturedRoom JSON, USDZ), photos, sketches and audio, stored in an object store keyed by **content hash** (SHA-256), uploaded resumably in chunks | Hash-based deduplication is internal. Every lookup, transfer, upload completion and download checks the device scope and its specific project’s asset grant (MS-017). Large files stay out of the project JSON. Interrupted uploads resume |
| Queue | Every change is an operation (opId, device id, the revision it's based on, the time it was made), kept on the device until acknowledged. This is ClockStore's pattern | Offline scanning and meetings work fully. Order and time are kept |
| Conflicts | Records are mostly append-only. Edits carry `baseRevision`; the service rejects a stale edit with the current version. The device keeps both and asks; the Mac is final for design data | No silent overwrite |
| Nearby transfer | iPhone to iPad at the meeting with Multipeer Connectivity with required encryption and mutually authenticated device identities (MS-018). Require user-confirmed pairing bound to the session and project, and reject unverified devices before exchanging manifests or data. The same records and assets go into the same queue, and the hash ids deduplicate later uploads | Scan on the phone, review on the iPad, even with no signal |
| Fallback | A `.csproperty` package (zip: manifest, records, assets) by AirDrop or Files, importable on the other device and on the Mac | Works when everything else fails, and serves as an export and backup format |
| Backup and recovery | The portal's copy plus the device's queue. A package export on demand. Asset hashes verified on restore | Recoverable from any one copy |

### Backend changes (identified, not made in M0)

- **Pairing and tokens:** `field` scope on device tokens, through a pairing kind `mobile`. Today's iOS tokens get `clock` only, unchanged. Revoking a `field` token doesn't touch the clock.
- **Endpoints:** `/field/api/<method>`, with an allow-list like `DEVICE_METHODS`:
  - `snapshot`, `inbox.append`, `inbox.list`;
  - `asset.begin`, `asset.part`, `asset.commit`, `asset.get`;
  - `ack`.
- **Storage:** an R2 bucket binding for assets (hash-keyed). KV or a Durable Object per job for snapshots and the inbox, serialized like the Shop Clock.
- **Connector tools for Cabinet Studio:**
  - `field_publish` (snapshot), `field_inbox` (read and mark merged), `field_devices` (pair and revoke);
  - all behind the `SHOP_KEY` as today.
- **Push:** optionally, an APNs notification "new snapshot" or "inbox item", using the existing APNs setup.
- **Limits and audit:** per-device rate limits and size caps; an audit log of field writes.

None of this is deployed or changed in M0. The live backend is untouched.

### Alternatives considered

| Option | For | Against | Verdict |
|---|---|---|---|
| Direct Dropbox from the app (OAuth on device) | No backend work | A full-Dropbox token on a phone (an app-folder scope can't reach the job folders); not scoped per project; no queue semantics | Not recommended |
| CloudKit (owner's iCloud) | Excellent offline sync between Apple devices | The Mac web app can't use it without CloudKit JS and a second store; data splits between iCloud and Dropbox | Not recommended as the system of record. Possible later as a device-to-device cache |
| Portal field-sync service | Scoped, revocable tokens; reuses the pairing and Durable Object patterns; the Mac decides what leaves | Backend work (M3); R2 storage cost (small) | **Recommended** |

## 6. Measurement integrity

A measurement has one of three standings, never inferred from where it's shown:

1. **Estimated: LiDAR.** From a scan, with the scan, capture, room and revision it came from.
2. **Field-verified: manual.** Typed from a tape or laser, with who, when, the device and the subject (a wall, an opening, an item).
3. **Approved: for manufacturing.** Set only in Cabinet Studio on the Mac by the owner, against a specific design revision. This is the existing production release field checks (`release.ts`, `measured`, `accepted`), which already require entered values.

**Rules:**
- A LiDAR figure can never satisfy a release check. A field-verified figure is offered to the release panel, and the owner approves it there.
- Provenance, timestamps, room links and revisions are kept on every value. A newer value supersedes an older one, and nothing is deleted.

**Today's importer:**
- it marks scanned sizes `measured: true` (MS-001);
- it keeps no link to the scan (MS-002);
- release isn't reached, because release uses its own entered values. That's a property to preserve, and M7 will test it.

## 7. Customer-facing mode

- **Two modes.** The iPad has a **Working** mode and a **Presenting** mode. Presenting is a separate set of views, built from a **customer-safe projection** of the records, not the working views with things hidden. It includes:
  - the customer, the property, room plans, selections with their customer prices;
  - inspiration, portfolio and the presentation;
  - the preliminary budget as a range, and the meeting summary the customer can see.
- **Never in the projection:**
  - costs, labor standards and hours, margins and markups;
  - the rate card and its spread;
  - private notes, other customers, administrative settings, credentials and the clock.

  These aren't hidden: they're never in the projection at all. The same rules as `presentation.ts` PRIVATE and `customerSafe.ts` apply, as one shared filter with tests.
- **Leaving Presenting** requires successful device-owner authentication with a system biometric or passcode prompt. Guided Access is recommended for meetings.
- **Notes typed in Presenting** are customer-visible by default and marked so. Private notes go to Working.
- **The ballpark rate card** (`meeting/ballpark.html`) is private. The customer sees the range.

## 8. Security and privacy

- **Credentials:** only scoped device tokens reach a device, in the Keychain. Never `SHOP_KEY`, Dropbox, QuickBooks or Gemini credentials.
- **Lock Screen:** project codes by default, as Shop Clock already offers.
- **Location:** only arrival and departure, as today. Scans carry no geolocation unless the owner adds the property address.
- **At rest:** photos and scans use Data Protection (complete until first unlock). Deleting a project on the device removes its assets after they're acknowledged.
- **Configuration:** Debug uses an on-device fictional Clock with isolated identifiers. Release reads its HTTPS portal hostname from local build configuration and makes no requests when it is missing (MS-007).

## 9. Approved decisions and remaining verification

- Use the existing Shop Clock bundle identity for Release, subject to signing and upgrade verification. Keep original and superseded captures. Retire the old Room Scan app after replacement testing.
- Use the owner’s Apple Developer membership, start with TestFlight, and plan for unlisted App Store distribution.
- Keep desktop-generated meeting summaries and iOS/iPadOS 17 as the minimum. Implement device-owner authentication for leaving Presenting in M6.
- Keep development on separate mobile branches. Merges, deployment and live data changes require separate authorization.
- M2/M3/M7 share a persistent property across projects through room and capture-revision links (MS-015). Rescans need explicit reference reconciliation, with ambiguous or missing walls and openings flagged for review (MS-016).
- Revocation denies future server access. Cleanup can be attempted when a device next communicates. An offline, lost device may retain local data (MS-019).
- A legacy measurement without adequate provenance needs field verification before it can become verified (MS-020).
