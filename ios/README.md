# Shop Clock for iPhone

Building it on the Mac with Claude Code: see [HANDOFF.md](HANDOFF.md).

This is a small native companion to Cabinet Studio, for the Shop Clock only. It uses the same timer and labor records as Cabinet Studio and the shop kiosk: the portal's clock, at `/clock/api`.

## What's in it

| Part | Where | What it does |
|---|---|---|
| App (SwiftUI) | `ShopClock/App` | Pairing. The clock screen: project, activity and time in large type, favorite activities as big buttons, break, pause, resume, clock out, the CNC. Project and activity pickers. Today's time to check: confirm detected time, assign it, fix times, see gaps. Settings. Reminders. |
| Shared code | `ShopClock/Shared` | `ClockStore`: the device token in the Keychain, the last state, changes waiting offline. The Live Activity. The App Intents. |
| Widget extension | `ShopClock/Widgets` | Lock Screen and Home Screen widgets. Control Center, Lock Screen and Action Button controls (iOS 18). The Live Activity and the Dynamic Island. |
| Shortcuts | `ShopClock/App/Shortcuts.swift` | Siri phrases and Shortcuts actions. |

The project is described in `project.yml` ([XcodeGen](https://github.com/yonaskolb/XcodeGen)) rather than as a checked-in `.xcodeproj`, so it stays readable and merges cleanly.

## What was and wasn't checked here

The code was written on Linux, where Apple's SDKs aren't available.

**Checked:**
- The Swift parses: a syntax check over every file.
- The app's models match what the portal actually sends, field by field (`npm run check:clock`).
- The portal side is tested in full: the clock, pairing, offline and late changes, simultaneous devices, Live Activity pushes, and the kiosk in a browser.

**Not checked, and needs a Mac with Xcode:**
- compiling against iOS;
- running on a phone;
- the Live Activity's look.

Expect the first build to need small fixes. Typical ones are an API name that differs between iOS versions, or a missing import.

## Building it the first time (on a Mac)

1. Install Xcode 16 or later from the Mac App Store, then XcodeGen: `brew install xcodegen`.
2. In this folder, run `xcodegen`, then open `ShopClock.xcodeproj`.
3. Sign in to Xcode with your Apple ID: Xcode → Settings → Accounts.
4. For both targets (ShopClock and ShopClockWidgets), go to Signing & Capabilities and pick your team. Xcode registers:
   - the bundle ids (`com.cjccustomcarpentry.shopclock` and `.widgets`);
   - the App Group (`group.com.cjccustomcarpentry.shopclock`);
   - the shared keychain group;
   - Push Notifications.
5. Plug in the iPhone, choose it as the destination, and press Run.
6. On the phone, open Shop Clock. In Cabinet Studio, go to Job & clock → Devices and detection → Pair a device, then type the code into the app.

## Live Activities started from the shop tablet (Apple push)

Without this step the app still works: the Live Activity starts and updates whenever the app is opened or used, and from widgets and Siri. With it, a timer started on the shop tablet or in Cabinet Studio starts and updates the Live Activity on the phone with the app closed (iOS 17.2 and later).

1. Go to developer.apple.com → Certificates, IDs & Profiles → Keys. Make a key with **Apple Push Notifications service (APNs)** ticked, and download the `.p8` file. It can only be downloaded once, so keep it safe.
2. In Cloudflare, open the `cjc-portal` worker → Settings → Variables and Secrets, and add four secrets:
   - `APNS_KEY_P8`: the whole text of the `.p8` file.
   - `APNS_KEY_ID`: the key's 10-character id.
   - `APNS_TEAM_ID`: your team id.
   - `APNS_TOPIC`: `com.cjccustomcarpentry.shopclock`.

   Secrets live only in Cloudflare. Never put them in this repository.
3. Job & clock → Devices and detection should now say "Live Activity pushes to the iPhone: on".

Development builds run from Xcode use Apple's sandbox push service, and say so when they register. TestFlight and App Store builds use the live service. The portal keeps each phone's tokens with the right one.

## Keeping it installed without rebuilding

| Way | Account | How long an install lasts | Owner's work |
|---|---|---|---|
| Xcode, free Apple ID | free | **7 days**, then the app stops opening. Push and App Groups aren't available on a free account. | Rebuild weekly. Not workable. |
| Xcode, paid developer account | $99 a year | 1 year | Rebuild yearly, from a Mac. |
| **TestFlight (internal testing)** | $99 a year | each build **90 days** | A new build at least every 90 days. Xcode Cloud can do this on a schedule. |
| **Unlisted App Store app** | $99 a year | indefinite; updates install automatically | One-time App Review, then upload updates. |
| Custom app (Apple Business Manager) | $99 a year + a D-U-N-S number | indefinite | More paperwork, no benefit for one person. |

**Recommendation: get a paid Apple Developer membership ($99 a year).** Then:
1. Start with **TestFlight internal testing**. Set up **Xcode Cloud** (25 compute hours a month are included) to build from the `main` branch every time it changes, plus a scheduled build monthly. Builds then reach the phone automatically through the TestFlight app and never hit the 90-day expiry.
2. Once the app has settled, submit it as an **unlisted App Store app**. Only someone with the link can find it, there's no expiry, and updates install like any other app. Apple reviews it once, and an unlisted request is a short form.

**Setting up Xcode Cloud (once, about 20 minutes, on the Mac):**
1. Do the first build above, so the project exists and signing works.
2. In Xcode: Product → Xcode Cloud → Create Workflow, and connect the GitHub repository when asked.
3. Workflow settings:
   - Start conditions: Branch changes on `main`, limited to files in `ios/`; plus a monthly schedule, so a fresh build always lands well inside 90 days.
   - Action: Archive (iOS).
   - Post-action: TestFlight Internal Testing, your own group.
4. `ci_scripts/ci_post_clone.sh` (already here) installs XcodeGen, makes the project and numbers each build.
5. On the iPhone, install TestFlight and accept the invitation; new builds then install themselves.

**Decisions only you can make:**
- whether to pay for the developer membership;
- the Apple ID it's under (yours, or the business's);
- whether to make the push key (above);
- whether to go unlisted on the App Store later.

## iOS versions

| Feature | Needs |
|---|---|
| The app, widgets with buttons, Live Activity with buttons, location reminders (`CLMonitor`), Siri and Shortcuts | iOS 17.0 (the minimum) |
| Live Activity started from the server (push-to-start) | iOS 17.2 |
| Control Center and Lock Screen controls, and the Action Button running a control | iOS 18 |
| Action Button running a Shortcut ("Start Shop Clock") | iPhone 15 Pro or later, iOS 17 |
| NFC tag → Shortcuts automation | iPhone XS or later |

## Platform limits to know about

- **A Live Activity lasts up to 8 hours**, then stays on the Lock Screen up to 4 more, then iOS removes it. Each time the app opens, or a change arrives by push (with the Apple key set up), a new one starts. The timer on the portal doesn't depend on it: if iOS removes or never shows a Live Activity, nothing about the labor changes.
- **The Live Activity can't hold a full project and activity list.** Its "Switch" button opens the app's picker, while pause, resume and clock out work in place.
- **Locked phone:** widget, control, Live Activity and Siri actions are set to run without unlocking, because the clock holds no money, documents or customer details beyond project names. To require Face ID, change `authenticationPolicy` to `.requiresAuthentication` in `Shared/Intents.swift`. After a restart, until the phone is first unlocked, the Keychain isn't readable and the buttons say the phone isn't paired.
- **Lock Screen privacy:** in Settings → "Show projects by", choose Code only. The Lock Screen, widgets and Live Activity then show a project code (like `SMI-4F2`) instead of the customer's name.
- **Siri phrases must include the app's name** ("Start face frames in Shop Clock"). That's Apple's rule for apps. For "Start assembly" on its own, make a personal shortcut with that name in the Shortcuts app running *Switch activity → Assembly*; Siri runs it by name. Changing the activity never asks for the project again.
- **Location** is watched only as arriving at and leaving the shop and today's jobsites (from the portal calendar's addresses). That uses region monitoring, not continuous GPS, and needs "Always" permission. A reminder only asks; nothing is recorded unless you tap Start or Clock out. No location history is kept, only the shop's position, which you set once.
- **Background:** iOS decides when background refresh runs. Changes made offline wait on the phone through restarts, are sent the next time the app or a widget runs, and keep the time they were made.
- **Apple Watch:** not built yet. The intents and `ClockStore` are written to be shared with a watchOS target (WidgetKit accessory complications, the same App Intents), and that's the next step when wanted. Until then, Shortcuts made on the iPhone can be run from the watch's Shortcuts app.
