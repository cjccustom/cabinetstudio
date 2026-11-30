# Cabinet Studio Mobile · M1c commissioning

November 29, 2026 Eastern. Application baseline `b33cc6592241b574eb9a54184c01df7395661f79`. Prior documentation checkpoint `fe626fa9d3438bfce630c4c81fbfd350b7a5d9c3`. Native Xcode 27.1 and Device Hub were used for account, certificate and device inspection.

## Status and required owner action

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
