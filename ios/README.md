# Cabinet Studio Mobile

The universal SwiftUI app targets iOS and iPadOS 17 or later. The Xcode project uses the existing ShopClock application and ShopClockWidgets extension targets. Clock uses the existing client and timer, pairing, queue, and reconciliation flows. Planned module screens are informational.

## Generate and build

1. Use full Xcode and XcodeGen. This checkpoint was built on Apple silicon with Xcode 27.1, Swift 6.4, the iOS 27.1 SDKs, and XcodeGen 2.49.0. Set the developer directory per shell if Command Line Tools is the system default.
2. Generate from the repository's `ios` directory. Open `CabinetStudioMobile.xcodeproj` and select scheme **ShopClock**.

```sh
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd ios
xcodegen generate
open CabinetStudioMobile.xcodeproj
```

The generated project, plists and entitlements come from `project.yml`. Run `xcodegen generate` again after changing that specification.

```sh
# From ios/, unsigned compile and link for app and embedded widget
xcodebuild -project CabinetStudioMobile.xcodeproj -scheme ShopClock -configuration Debug \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
xcodebuild -project CabinetStudioMobile.xcodeproj -scheme ShopClock -configuration Release \
  -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
./Tests/check-demo.sh
```

For shell environments that prohibit Swift from creating its nested macro sandbox, use a regular macOS terminal or Xcode. The review session used `OTHER_SWIFT_FLAGS='$(inherited) -Xfrontend -disable-sandbox'` on the build command only.

## Run a fictional Clock session

Use the **Debug** Run configuration. Its distinct identity, App Group, Keychain group and URL scheme keep it separate from an existing Shop Clock installation. The simulated service runs inside the app and sends no portal or APNs requests.

1. In Xcode, choose an iPhone simulator and run. The default tab is Clock. Pair with **DEMO2026**. The projects are Sample Kitchen and Sample Mudroom. Start a timer, switch project/activity, pause or break, resume and clock out. Verify the interval in **Today** and confirm or reassign a sample entry.
2. In **Clock → Settings**, enable **Simulate offline clock**, perform several timer actions, and confirm that the waiting count appears. Close and reopen the app while offline. Disable the toggle, refresh Clock, and confirm the waiting count clears and the entries appear once with their original times.
3. On iPhone, open **Workspace**. On an iPad simulator, run the same build and verify the sidebar at regular width. Narrow the iPad window and verify the compact tabs. The planned modules should be labeled, and Scan should be absent in both simulators. On a supported physical device, Scan should show a planned screen. No capture starts in M1.
4. In Simulator or on hardware, validate the `shopclock-demo://today` and `shopclock-demo://pick` links return to Clock from Workspace. Add Shop Clock widgets where supported. Unsigned simulator builds may lack the shared container required for widgets to read app state.

## Owner installation on a physical iPhone and iPad

- Use devices running iOS or iPadOS 17 or later. Connect them by USB, unlock, tap **Trust** if prompted, and enable **Settings → Privacy & Security → Developer Mode** if required. Confirm the devices appear in Xcode. Use **Product → Scheme → Edit Scheme → Run** to confirm the Debug configuration.
- In **Signing & Capabilities**, select the owner’s existing Apple team for **ShopClock** and **ShopClockWidgets**. Use **manual signing** and select existing compatible development profiles. For Debug, the expected app and extension IDs are `com.cjccustomcarpentry.shopclock.demo` and `com.cjccustomcarpentry.shopclock.demo.widgets`. Both profiles must allow `group.com.cjccustomcarpentry.shopclock.demo` and the prefixed `com.cjccustomcarpentry.shopclock.demo.shared` Keychain group. The app profile must also allow the development push entitlement declared by the target. If a compatible profile is missing, stop before requesting or creating signing assets.
- Choose each connected device in Xcode and use **Product → Run**. Confirm the **Demo · fictional labor records** banner before pairing. Repeat the fictional timer and reconciliation checklist. Check iPad regular and compact layouts, and check Scan visibility on one RoomPlan-supported device and one unsupported device.
- On the physical devices, add Home Screen and Lock Screen widgets where supported. Check live start/update/end, Dynamic Island on a device that has it, App Intents in Shortcuts, Siri recognition of the renamed app, reminder notification permissions, and the iOS 18+ system controls on supported OS versions. Device-only results remain outstanding for M1.

## Production commissioning and TestFlight

See [the M1d commissioning report](../docs/mobile/M1D-COMMISSIONING.md) for offline verification, the portal readiness gates, and the internal TestFlight checklist. Use `Config/Portal.local.xcconfig.example` as the local configuration template. Keep the hostname blank for safe archive preflight.

## Owner-authorized portal and signed upgrade verification

Release retains the original bundle ID `com.cjccustomcarpentry.shopclock`, the `.widgets` suffix, App Group `group.com.cjccustomcarpentry.shopclock`, shared Keychain suffix `com.cjccustomcarpentry.shopclock.shared`, and the `shopclock` URL scheme. Use an isolated test device with the previous signed Shop Clock build and a **non-production** portal containing only fictional records. Pair that earlier build to the same test portal before installing the candidate. A fresh install cannot prove upgrade continuity.

1. Create the ignored file `ios/Config/Portal.local.xcconfig` with the values below, substituting your existing team ID and a non-production HTTPS hostname. Use just the hostname. Leave it blank for a Release build with portal access disabled.

```xcconfig
DEVELOPMENT_TEAM = YOURTEAMID
CLOCK_SERVER_HOST = clock-sandbox.example.invalid
CLOCK_APNS_ENVIRONMENT = development
```

2. Set the scheme Run configuration to **Release**. Choose existing matching profiles for both targets. Inspect the previous and candidate signed app and extension entitlements with `codesign -d --entitlements :- /path/to/ShopClock.app` and the corresponding `.appex` path. Compare signing team, Application Identifier prefix, App Group, Keychain access groups, and app APNs entitlement. Use a build number higher than the installed build if required by the installation path.
3. On the test device, start a fictional timer and queue at least one offline operation in the prior build. Install the candidate over it without uninstalling. Confirm pairing, cached state, the running timer, queued operations, widgets and existing Shortcuts survive. Reconnect to the same test portal and verify replay exactly once. Repeat with iPad where a prior install exists.
4. For new portal pairings, use **Cabinet Studio → Job & clock → Devices and detection → Pair a device** in the test environment and enter its one-time code in the mobile app. Test the APNs topic for the retained app identifier using the already authorized non-production service and matching APNs lane. Development signing uses the sandbox lane. Test update/end and push-to-start on iOS 17.2 or later, with the app outside the foreground. No APNs key changes are needed unless separately authorized.
5. Record results before any TestFlight submission. TestFlight and intended unlisted App Store distribution are later acceptance steps. Archive/export review must match the distribution push entitlement and lane.

See [acceptance criteria](../docs/mobile/ACCEPTANCE-CRITERIA.md) and [current sprint](../docs/mobile/CURRENT-SPRINT.md).
