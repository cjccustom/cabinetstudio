# Handoff: building Shop Clock for iPhone on the Mac, with Claude Code

This is for **Claude Code running on Cody's MacBook Air**, and for Cody alongside it. The iPhone app was written in a Linux cloud session, which had no Xcode. It has been syntax-checked and contract-tested against the portal, but **it has never been compiled**. The job here is to compile it, fix what Xcode finds, sign it, install it, turn on Apple push, and set up automatic TestFlight builds.

Claude Code should do every step it can. The steps marked **[Cody]** need a person: an Apple sign-in, a tap on the phone, or a password.

## 0. Context to read first (Claude Code)

| File | Why |
|---|---|
| `ios/README.md` | Targets, iOS versions, limits, distribution choices |
| `docs/audit/shop-clock.md` | How the clock works; what was tested and what wasn't |
| `portal/src/clockCore.ts` | The authoritative timer rules: one timer, opIds, late offline changes, no overlaps |
| `portal/src/clockDO.ts` | The device API at `https://cjc-portal.cody-ac4.workers.dev/clock/api/<method>`, with a Bearer device token |
| `portal/src/apns.ts` | The Live Activity push payload the app's `ShopClockAttributes.ContentState` must decode |
| `scripts/check-clock.ts` | The contract test, which reads the Swift models and checks them against the portal's real answers |

**Ground rules:**
- **The portal's clock is the record.** Never make the app keep its own labor history, and never let the Live Activity, a widget or a notification create or change entries except through the API.
- **Secrets never go in the repository, the chat, logs or commits.** That covers the `.p8` key, device tokens and the SHOP_KEY.
  - The development team id and bundle ids are fine to commit.
  - The SHOP_KEY isn't needed for any of this. Don't look for it.
- **Work on the `ios` branch.** Commit in small steps and push. Don't merge to `main`; Cody decides that.
- **Don't deploy the portal from the Mac.** If a portal change is needed, commit it on its own branch and say so; deploys are done from a cloud session with Cody's go-ahead.
- **Testing makes real entries** on Cody's clock.
  - Use the **"Shop and business"** project with the **Other** activity.
  - Delete test entries afterwards (Today's time → entry → … or in Cabinet Studio's Check a day).
  - Never use a customer's project for tests.

## 1. The Mac

**[Cody]**
1. Enroll in the Apple Developer Program ($99 a year) at developer.apple.com/programs. Use the Apple ID you want the app under. Enrollment can take a day.
2. Install **Xcode** from the Mac App Store. Open it once, accept the license, and let it install the iOS platform.
3. In Xcode → Settings → Accounts, add that Apple ID.
4. On the iPhone, turn on **Developer Mode**: Settings → Privacy & Security → Developer Mode. The phone restarts. Then connect it to the Mac by cable and tap **Trust**.

**Claude Code** (in Terminal):
```sh
xcode-select -p || sudo xcode-select -s /Applications/Xcode.app      # [Cody] types the Mac password if asked
xcodebuild -version                                                   # Xcode 16 or later
command -v brew || /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install xcodegen gh node
gh auth status || gh auth login                                       # [Cody] approves in the browser
```

## 2. The repository

```sh
mkdir -p ~/Developer && cd ~/Developer
gh repo clone cjccustom/cabinetstudio
cd cabinetstudio
git checkout ios || git checkout -b ios origin/main
npm ci                                       # for the contract test
npm run check:clock                          # should print "All … clock checks passed"
```

The folder is in `~/Developer` on purpose: a folder inside a hidden directory under the home folder can't be shared with a cloud session later.

## 3. Generate and compile (simulator first)

1. Find the team id: developer.apple.com → Account → Membership details (10 characters). Put it in `ios/project.yml` under `settings.base.DEVELOPMENT_TEAM`, and commit it.
2. Generate and build:
   ```sh
   cd ios
   xcodegen
   xcodebuild -project ShopClock.xcodeproj -scheme ShopClock \
     -destination 'platform=iOS Simulator,name=iPhone 16' -configuration Debug build 2>&1 | xcbeautify || true
   ```
   Use `brew install xcbeautify` for readable output, or drop the pipe.
3. Fix compile errors, rebuild, repeat. These are the places most likely to need attention, because none of the code has been compiled:

| Where | What to check |
|---|---|
| `Shared/Intents.swift` | `static var authenticationPolicy` (the property name and its availability on iOS 17). `LiveActivityIntent` conformance. `DisplayRepresentation(title:synonyms:)` |
| `Widgets/Widgets.swift` | iOS 18 `ControlWidget`, `ControlWidgetToggle`, `ControlValueProvider`, `SetValueIntent` signatures. `if #available` inside `WidgetBundle`. `.widgetURL` on `DynamicIsland` |
| `App/Reminders.swift` | `CLMonitor` APIs (`events`, `add(_:identifier:assuming:)`, `identifiers`, `remove`) and actor isolation |
| `App/ShopClockApp.swift` | `.backgroundTask(.appRefresh(...))`, `@MainActor` on the delegate |
| `Shared/ClockStore.swift` | `@unchecked Sendable` and strict-concurrency warnings. Keep Swift 5 mode (`SWIFT_VERSION: 5.10`) unless moving to 6 is trivial |
| Widget extension | it compiles `Shared/` too. Anything app-only (`UIApplication`, `Reminders`) must stay out of `Shared/` |

4. **Keep the JSON contract.**
   - Don't rename fields in `Shared/Models.swift` or in `ShopClockAttributes.ContentState`.
   - If a field has to change, change the portal too, on a separate branch.
   - Re-run `npm run check:clock` after touching Swift models.
5. Run in the simulator and pair with a code. **[Cody]** In Cabinet Studio, open Job & clock → Devices and detection → Pair a device; the code lasts 15 minutes. Check that:
   - the clock state loads;
   - start, switch activity, break, resume and clock out work, and the kiosk or Cabinet Studio shows the same within 20 seconds;
   - the Live Activity appears in the simulator.

## 4. The iPhone

```sh
xcrun devicectl list devices                                   # the phone's identifier
cd ios && xcodebuild -project ShopClock.xcodeproj -scheme ShopClock -configuration Debug \
  -destination 'generic/platform=iOS' -allowProvisioningUpdates -derivedDataPath build build
xcrun devicectl device install app --device <identifier> build/Build/Products/Debug-iphoneos/ShopClock.app
xcrun devicectl device process launch --device <identifier> com.cjccustomcarpentry.shopclock
```

- With `-allowProvisioningUpdates` and Cody's account signed in, Xcode registers:
  - the bundle ids;
  - the App Group `group.com.cjccustomcarpentry.shopclock`;
  - the keychain group;
  - Push Notifications.
- If signing fails, open the project in Xcode and tick **Automatically manage signing** for both targets (ShopClock and ShopClockWidgets) with the team selected. Then build from the command line again.
- **[Cody]** Pair the phone, allow notifications, and add the Lock Screen widget (long-press the Lock Screen → Customize). On iOS 18, also add the Control Center control.

**Checks on the device.** Record each result in `docs/audit/shop-clock.md` under a new "On the iPhone" heading:

| Check | How |
|---|---|
| Offline | Airplane mode. Switch activity twice, then turn airplane mode off. Both changes reach the portal in order, at the times they were made. |
| App closed | Swipe the app away and use the Lock Screen widget's start/pause button. |
| Restart | Restart the phone. Until the first unlock, the buttons say "not paired"; after unlocking, they work. |
| Live Activity dismissed | Swipe it away. The timer carries on, and the next change or opening the app brings a new one. |
| Two devices at once | Tap Switch on the kiosk and the phone together. One timer, no overlap. |
| Forgotten timer | Start the timer at about 6:55 pm. At 7 pm (the clock's end of day) a notification asks "Still on the clock?". Nothing stops by itself; **Clock out** in the notification stops it. |
| Siri | "Start Shop Clock", "Start face frames in Shop Clock", "Take a break in Shop Clock", "Clock out with Shop Clock". |

## 5. Apple push (Live Activity started from the tablet)

**[Cody]**
1. Go to developer.apple.com → Certificates, IDs & Profiles → Keys → **+**. Name it "Shop Clock push", tick **Apple Push Notifications service (APNs)**, then Continue and Register.
2. **Download the `.p8` file once** and put it in your password manager. Note its **Key ID**.

**Claude Code** puts it into Cloudflare as secrets, without printing it:
```sh
cd ~/Developer/cabinetstudio
npx wrangler login                                   # [Cody] approves in the browser
P8=~/Downloads/AuthKey_XXXXXXXXXX.p8                 # the downloaded file
npx wrangler secret put APNS_KEY_P8  --name cjc-portal < "$P8"
printf '%s' 'KEYID12345'                         | npx wrangler secret put APNS_KEY_ID  --name cjc-portal
printf '%s' 'TEAMID1234'                         | npx wrangler secret put APNS_TEAM_ID --name cjc-portal
printf '%s' 'com.cjccustomcarpentry.shopclock'   | npx wrangler secret put APNS_TOPIC   --name cjc-portal
rm "$P8"                                             # only after Cody confirms it's in the password manager
```

- `wrangler secret put` creates a new version of the worker with the same code, so this counts as a settings change, not a code deploy.
- Never `cat` the key or echo the secret values.

**Then verify:**
- Job & clock → Devices and detection says "Live Activity pushes to the iPhone: on".
- With the app **closed** on the phone, start the timer on the kiosk. Within a few seconds the Live Activity appears (iOS 17.2 or later). Pause on the kiosk, and it shows Paused.
- If nothing arrives, run `npx wrangler tail cjc-portal`, make a change, and look at the response. The portal also keeps the last 50 push errors in its KV under `apnslog`.
- **Development builds use Apple's sandbox push service.** The app registers its tokens as sandbox in Debug, while TestFlight builds use the live service. If pushes fail on a TestFlight build, check that the token was registered without `sandbox`.

**A possible platform problem.** Apple's push service needs HTTP/2. If Cloudflare Workers can't reach it (errors in `apnslog` such as a protocol or connection failure), don't work around it on the Mac. Write it up; the portal side needs a different route, decided in a cloud session.

## 6. Automatic TestFlight builds (Xcode Cloud)

**[Cody]**, with Claude Code guiding:
1. **App Store Connect → Apps → + New App**: iOS, name **"CJC Shop Clock"** (App Store names must be unique, so "Shop Clock" alone is probably taken), bundle id `com.cjccustomcarpentry.shopclock`, SKU `shopclock`, Full Access.
2. In Xcode, open `ios/ShopClock.xcodeproj` (made by `xcodegen`) → Product → Xcode Cloud → **Create Workflow**. Grant access to the GitHub repository `cjccustom/cabinetstudio` when asked.
3. Set up the workflow:
   - **Start conditions:** Branch Changes on `main`, limited to `ios/`. Add a **Scheduled** start (monthly) so a fresh build always exists inside TestFlight's 90-day limit.
   - **Environment:** latest release Xcode.
   - **Action:** Archive, iOS, with distribution preparation "TestFlight (Internal Testing Only)".
   - **Post-action:** TestFlight Internal Testing, a group with Cody in it.
4. `ios/ci_scripts/ci_post_clone.sh` already installs XcodeGen, generates the project, and uses Xcode Cloud's build number, so every build counts up. No other setup is needed.
5. Merge `ios` to `main` (with Cody's OK) and watch the first Xcode Cloud build. **[Cody]** On the iPhone, install **TestFlight** and accept the invitation; later builds then install themselves.
6. Switch the installed app from the development build to the TestFlight build, then pair again. A new install has a fresh Keychain.

**Later, once settled:** submit for review as an **unlisted** App Store app. That means no expiry and normal updates.

## 7. Done means

- [ ] Builds clean for simulator and device, with no warnings that point at real bugs.
- [ ] Installed on Cody's iPhone and paired.
- [ ] Every check in step 4 passes, with results recorded.
- [ ] Push secrets set; a timer started on the kiosk shows on the phone with the app closed.
- [ ] Xcode Cloud workflow running; the first TestFlight build installed.
- [ ] Test entries removed from the clock.
- [ ] All changes committed on `ios` and pushed, with a short summary for Cody: what was fixed, what was tested, what isn't working.
