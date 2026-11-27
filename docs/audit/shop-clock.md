# Shop Clock: automation, kiosk and iPhone

Branch `shop-clock`, from `main` at `2fcdda9` (Phase 4, published as version 313). Synthetic data only. Nothing in this work has been deployed or published yet.

## Commits, in the requested order

| Step | Commit | What |
|---|---|---|
| 1. Authoritative API | 7bec24c | One timer and labor record in a Cloudflare Durable Object. Device API, pairing, revocation, Live Activity push sender. |
| 2. Kiosk | 54e0756 | `/clock`: a standalone page, installable, works offline. Clock tools for Cabinet Studio; the Durable Object in the deploy. |
| 3. Detection in Cabinet Studio | c5ba262 | Cabinet Studio on the portal's clock (one-tap move, entries copied). Provisional desk time; new clock panel. |
| 4–7. iPhone | 71f056a, d567a52 | API additions for the phone, plus a contract test. SwiftUI app, widgets, controls, Live Activity and Dynamic Island, App Intents and Siri, reminders. |
| 8. Reconciliation and reports | 6290125, (tests) | Daily check, tracking completeness, comparison across operating periods. |

## Architecture: why a Durable Object

**Before.** The clock lived in Cabinet Studio's own database on claude.ai. Only the Cabinet Studio page could reach it, so a shop tablet or an iPhone couldn't use it.

**Now.** The clock lives on the portal, in one Durable Object.
- It handles one request at a time, so simultaneous presses from several devices can't create two timers.
- Every interface goes through it, and it is the only record:
  - Cabinet Studio, through the shop connector (`clock_*` tools);
  - the kiosk and the iPhone, through `/clock/api/<method>` with a device token.
- KV, the portal's existing store, is eventually consistent, so it isn't suitable for this.

**Moving the clock to the portal** is one tap on the Job & clock tab.
- It copies every entry and CNC run by id, exactly as they are.
- The originals stay in Cabinet Studio's database. Nothing is deleted, so the move can be undone.

**Device credentials** are separate from the SHOP_KEY.
- Each device pairs with an 8-character code from Cabinet Studio. The code works once, for 15 minutes.
- Only the token's hash is stored.
- Each device can be removed on its own, and is limited to 600 requests an hour.
- A device can run the clock and correct time. It can't change the jobs list, import, or export.
- Devices see project names, codes and client names, but no prices or money.

## Timer rules (all tested)

- **One timer.** Switching ends the last activity at the moment of the switch. Changing the activity keeps the project. Shop-only activities (marketing, admin, maintenance) go on the shop's own time.
- **Idempotent.** Each change carries an `opId`, and sending it again changes nothing.
- **Offline changes keep the time they were made.**
  - A change newer than the clock's last change applies as usual.
  - An older one rewrites only the stretch up to the next change the clock already knew about, then marks what it touched with "check".
  - A random run of 400 changes from 3 devices, a quarter of them offline and late, never produced overlapping labor.
- **No overlapping owner labor.**
  - A correction that overlaps is refused, or trims the others, or fits into free time, as the owner chooses.
  - Detected time fills only free time and never runs over the running timer.
- **The CNC's run time is kept apart** from the owner's (attended or not), so concurrent work isn't counted twice.
- **A forgotten timer is flagged, never stopped by itself.** The owner says when work stopped.
- **The Live Activity only displays the clock.** If iOS ends it, dismisses it, or a push fails, the labor records are unchanged.

## Activities

The full list from the request is included, along with breaks (pause and break). The clock's earlier tasks keep their ids, so old entries keep their meaning. An activity removed from the list is archived, not deleted.

Each activity rolls up into the quote's estimate buckets for estimate against actual. For example, face frames count as casework and engineering counts as design.

## Tests

| Suite | Result |
|---|---|
| `check:clock` (core, Durable Object, device API, pairing, revocation, Apple push with ES256 signing, detection rules, reconciliation, periods, iPhone contract, backup v4) | **92 passed** |
| `check:kiosk` (Chromium against the worker): pairing, one-tap switching, break, offline changes surviving a reload, reconnection in order, a change from Cabinet Studio appearing, forgotten timer, phone layout | **18 passed** |
| `check:browser-clock` (built app against the worker): move with entries kept, clock in, tablet change shown, break, overlap refused and fixed, clock out | **11 passed** |
| model, audit (100), failures (22), design (72), drawings (43), phase4 (93), business (97), browser saves (16), browser design (15), rehearsal, `tsc`, portal type check | all passed |
| Swift syntax (tree-sitter), every file in `ios/` | 0 problems |

### Acceptance items

| Item | Status |
|---|---|
| Existing projects and labor preserved | Tested: copied by id, unchanged; originals kept. |
| No duplicate or overlapping owner labor | Tested: 20 simultaneous starts from 4 devices; the 400-change random run. |
| Sync across devices | Tested: kiosk ↔ Cabinet Studio. iPhone: models checked against real answers, **not run on a device**. |
| Offline and reconnection | Tested in the kiosk. iPhone queue written the same way, **not run on a device**. |
| Forgotten timers | Tested: core, kiosk and Cabinet Studio. |
| App closed, device restarted | Kiosk: the queue survives a reload. iPhone: the queue lives in the App Group; **not run on a device**. |
| Live Activity expiry and dismissal | Designed so it can't affect records (tested that push failures don't). **Not run on a device.** |
| Timer accuracy independent of the iPhone | Tested: the server alone is the record. |
| Backup and recovery | Tested: backup v4 includes labor, runs, and the clock's settings and arrivals; restore puts labor back on the portal. |

## Remaining limits

- **The iPhone app hasn't been compiled.** There's no Apple SDK on Linux. It has passed a syntax check and a field-by-field check against the portal. The first Xcode build may need small fixes. `ios/README.md` has the build steps, costs, iOS versions and limits.
- **Apple push to the Live Activity hasn't been tried against Apple.**
  - It's signed and shaped per Apple's documentation, and tested against a stand-in.
  - It's off until the `.p8` key and three ids are added as Cloudflare secrets.
  - Apple requires HTTP/2. Community libraries indicate Workers can reach APNs, but that's unconfirmed here.
  - Without push, the Live Activity still starts and updates from the phone itself.
- **Siri phrases must include "Shop Clock".** For bare phrases like "Start assembly", make personal shortcuts. This is in the app's Settings and the README.
- **Apple Watch:** not built. The code is ready to share with a watchOS target.
- **Voice input** for corrections uses the keyboard's dictation (iPhone). Cabinet Studio's page doesn't declare the dictation capability yet.
- **Location reminders** use region monitoring (at most 20 places) and need "Always" permission. Jobsite places come from calendar addresses, geocoded on the phone.

## Needed from the owner

1. **Portal deploy** (approval). This creates the Shop Clock's Durable Object on Cloudflare: a new resource, on the free tier for SQLite-backed objects. It also adds `/clock` and the device API.
2. **Merge and publish Cabinet Studio** (approval). The publish adds the 13 `clock_*` tools to the page's CJC Portal connector list. Claude.ai asks once to allow them.
3. **Move the clock** (one tap, on Job & clock, after 1 and 2). Then pair the shop tablet: open `/clock` on it, type the code, and add it to the Home Screen.
4. **iPhone:**
   - an Apple Developer membership ($99 a year);
   - a Mac with Xcode for the first build;
   - optionally the APNs key, for push-started Live Activities;
   - the distribution choice. Recommended: TestFlight via Xcode Cloud, then an unlisted App Store app.
