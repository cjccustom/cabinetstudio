# Cabinet Studio Mobile · M1c commissioning

November 29, 2026 Eastern. Application baseline `b33cc6592241b574eb9a54184c01df7395661f79`. Prior documentation checkpoint `fe626fa9d3438bfce630c4c81fbfd350b7a5d9c3`. Native Xcode 27.1 and Device Hub were used for account, certificate and device inspection.

## Initial session and owner handoff

Device Hub listed the physical **iPhone 15 Pro, iOS 18.7.8**, and reported **Connection timed out** when opening it. It did not list a physical iPad. The iPad (A16) seen in Device Hub was a simulator. Physical trust, Developer Mode and install readiness were unverified on both devices.

1. Connect both devices directly to the Mac with USB data cables. Unlock each device and accept **Trust This Computer** if it appears. In Xcode choose **Manage Devices** from the run-destination menu and confirm both physical devices appear as available. If the iPhone still times out, reconnect by USB while unlocked and verify it appears in Finder under **Locations** before retrying Device Hub.
2. If Developer Mode is required, use **Settings → Privacy & Security → Developer Mode** on each device. Restart, confirm and enter the passcode on that device. If the option is absent, initiate pairing with the Mac first. Leave the devices unlocked and connected while commissioning.
3. Resume the signed Debug installation once Device Hub can communicate with both devices. Xcode already displayed the saved Apple Developer team with an Admin role. Handle any new Apple authentication prompt on the Mac.

[Apple’s device run guide](https://developer.apple.com/documentation/Xcode/running-your-app-on-simulated-or-physical-devices) · [Apple’s Developer Mode instructions](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)

## Debug signing status

Xcode’s team certificate inventory showed an existing certificate record. Its type and usability for demo signing were not established. The Codex shell reported zero valid code-signing identities. Verify the certificate and private key together in native Xcode before requesting a new identity. Matching development profiles and device registrations were unverified. No certificate, profile, device registration or Apple Developer resource was created or changed in this session.

The authorized configuration is the **ShopClock** Debug application `com.cjccustomcarpentry.shopclock.demo`, the **ShopClockWidgets** extension `com.cjccustomcarpentry.shopclock.demo.widgets`, App Group `group.com.cjccustomcarpentry.shopclock.demo`, and Keychain access group `$(AppIdentifierPrefix)com.cjccustomcarpentry.shopclock.demo.shared` on both targets. The Debug app declares `aps-environment=development`. Use or create only the compatible development identity and the two iOS App Development profiles covering both physical devices, and register or associate the demo identifiers and group only as needed. See [M1b signing inventory](M1B-COMMISSIONING.md#signing-inventory-and-owner-authorization).

After selecting the **ShopClock** scheme and confirming **Run → Debug**, build and sign in Xcode for each physical destination. Verify **Demo · fictional labor records** at launch. Pair with `DEMO2026` and use only Sample Kitchen and Sample Mudroom. The Debug demo works with local fictional data. Production service access was never attempted.

## Actual results

| Acceptance check | Physical iPhone | Physical iPad |
|---|---|---|
| Device visibility | Known device, connection timed out | Absent from Device Hub |
| Signed build, install, launch and Demo banner | Untested | Untested |
| Adaptive navigation and positive/negative LiDAR gating | Untested | Untested |
| Project/activity selection, timer, offline recovery and daily reconciliation | Untested | Untested |
| Home Screen and Lock Screen widgets, Live Activities, App Intents and Shortcuts | Untested | Untested |
| Dynamic Island | Untested on physical hardware | Outside iPad hardware scope |

**MS-023.** The iPad (A16) simulator on iPadOS 27.0 eventually displayed the pairing screen, fictional banner and regular-width sidebar on the unchanged M1 build. Scan was absent. This demonstrates successful rendering after the earlier blank window. The initial delay was neither timed nor traced to an application defect, and physical cold launch remains open. See `screenshots/ipad-simulator-launch.png` in the delivery.

**MS-024.** Reviewed the Today selection path and fictional assignment handling. M1b displayed daily entries while Confirm and Assign stayed disabled during attempted selection. M1c did not obtain a new completed reconciliation interaction. The result remains open for physical reproduction before any source correction.

**Additional simulator evidence.** The iPhone 18 Pro simulator showed a running demo Live Activity in Dynamic Island. The expanded view displayed Sample Mudroom and timer controls. Control execution and a Shortcuts run were not verified. See `screenshots/iphone-simulator-live-activity.png` in the delivery.

No source changes were made. The delivery contains documentation and simulator evidence. It contains no signing material or device identifiers.

## Follow-up · Physical iPhone connected

After the iPhone 15 Pro (iOS 18.7.8) was connected by USB, Device Hub could communicate with it. Native Xcode selected the physical iPhone and the ShopClock Run action’s Debug configuration. The first build reported that both targets needed a team. Xcode found no eligible reusable profiles for either demo identifier. The owner’s Apple Developer team was selected with automatic signing for the two Debug targets only. Release still had no target team in the generated project. Apple Development signing and embedded profiles were used for the Debug app and widget. The identity’s reuse or creation was not separately determined.

**Physical iPhone result:** Xcode built, signed, installed and reported ShopClock running on the physical iPhone. Both built products reported demo mode with an empty portal hostname. Device Hub could not share the iOS 18.7.8 screen because its screen sharing requires iOS 27.0 or newer. The banner and user interactions were not observed. The Codex shell could not independently verify the embedded profiles or signature, so signing and installation evidence is from native Xcode.

**Physical iPad result:** No physical iPad was available. Build, install, launch and runtime checks remain pending. The iPad A16 simulator is separate evidence.

**Next observation:** On the iPhone, open **Cabinet Studio Mobile** and confirm **Demo · fictional labor records**. Use `DEMO2026` to pair and the fictional projects for runtime testing. Connect the physical iPad by USB, unlock it and confirm Trust if prompted. MS-023, MS-024 and the remaining physical runtime checks stay open. No production endpoint was used.

## Owner acceptance · iPhone Lock Screen retest

The owner reported 13 of 16 physical iPhone checks passed, including daily reconciliation, Dynamic Island timer, widget availability and LiDAR capability detection. Offline operation and recovery were untested. MS-024 was not reproduced on the physical iPhone.

For MS-025, the owner initially reported that the Lock Screen card was absent on iOS 18.7.8 with applicable permissions enabled. The review confirmed that the embedded widget bundle registers Shop Clock's `ActivityConfiguration`, with separate closures for the Lock Screen and Dynamic Island. The Debug demo uses its existing identifiers, shared groups and local ActivityKit requests without push tokens. The existing controls use App Intents. The unchanged iOS 27.0 simulator rendered the Lock Screen card with the project, activity, timer and action buttons, and showed the Live Activity authorization prompt. The owner then reported that the card worked on the installed physical iPhone build. This verifies that the presentation can appear on the affected device. The initial cause and individual Lock Screen actions remain unverified. No source correction or repeat installation was needed for the observed retest.
