# Cabinet Studio Mobile · M1b device commissioning

November 29, 2026 (Eastern time). Application baseline `b33cc6592241b574eb9a54184c01df7395661f79`. Xcode 27.1 (`27A9275`) on the owner's Mac. The independently accepted M1 build logs apply to this application source. M1b used the Debug demo and made documentation updates only.

## Simulator diagnosis

- The Codex shell reproduced XPC connection failure from `xcrun simctl`, including a denied CoreSimulator log write. `simctl list devices booted` still exited 1 while the graphical Device Hub could operate an active iPhone simulator on the same Mac. A CLI physical-device inventory also timed out in the shell.
- Native Xcode could enumerate iOS/iPadOS 27.0 destinations and an iPhone 27.1 destination. Device Hub booted iPhone 18 Pro and iPad (A16) on 27.0. Xcode built and installed the demo on the iPhone. The interactive iPhone app opened from SpringBoard after the initial debugger launch appeared blank. A manual pause during the blank launch landed in a dyld debugger-notification frame. That observation does not establish a debugger root cause.
- The side-by-side result points to access limitations in the Codex execution context. It rules out a missing iOS 27.0 runtime or a host-wide CoreSimulator outage for the working native route. The exact sandbox rule or shell-service failure remains unisolated. There was no change to system security, service configuration or installed runtimes.

### Reproduce from the owner's Mac

1. In the ordinary Terminal app, run `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer /usr/bin/xcrun simctl list devices booted` while a Device Hub simulator is visible. Compare the output with the Codex-shell error. This per-command Xcode selection leaves the machine-wide preference alone.
2. Open `ios/CabinetStudioMobile.xcodeproj`, select the **ShopClock** scheme, then choose **iPhone 18 Pro** or **iPad (A16)** in Xcode's destination pop-up. Use **Product → Run**. Xcode 27 presents the simulator in **Device Hub**. If the debugger launch stays on a white screen, stop it, open the installed **Cabinet Studio Mobile** app from simulated Home/Spotlight, or turn off **Debug executable** for the Run action while keeping the configuration **Debug**.
3. If the ordinary Terminal also fails, record the exit status and first unredacted error category without forwarding user paths or device identifiers. Check **Xcode → Settings → Components** for iOS platform and runtime availability. If the runtime is installed but both Terminal and Device Hub fail, quit Device Hub and Xcode, reopen Xcode, and retry. Use the exact error to guide further diagnosis. System permission changes are outside this procedure.

[Running on simulated or physical devices](https://developer.apple.com/documentation/Xcode/running-your-app-on-simulated-or-physical-devices)

## Observed runtime results

All rows refer to the Debug fixture. Physical iPhone and iPad were not installed or exercised.

| Check | iPhone 18 Pro simulator, iOS 27.0 | iPad (A16) simulator, iPadOS 27.0 |
|---|---|---|
| Build, install and launch | Native Xcode installed the app. A Home/Spotlight launch showed the demo banner and pairing form. Notification permission was declined for this run. | Simulator boot and app installation observed. The app foregrounded with its name in the status area, but its content stayed white after both the Xcode and Home Screen attempts. Interactive launch failed in this simulator session (MS-023). |
| Adaptive navigation and RoomPlan gating | Clock and Workspace tabs observed. Workspace showed Meeting, Fieldwork, Present and Sync as planned. Scan was absent. Positive LiDAR detection remains a hardware check. | Untested. |
| Demo pairing and selection | Paired with `DEMO2026`. Switched from Sample Kitchen to Sample Mudroom and from Assembly to Finishing. | Untested. |
| Timer lifecycle | Observed Working → Paused → Working → Not Clocked In, including clock-out confirmation. | Untested. |
| Offline and recovery | Pausing with the simulated connection off applied the state locally and displayed “Offline: 1 change waiting”. Turning the simulation off cleared the notice and retained the paused state. Exact-once timing and replay after relaunch were not measured in the UI. | Untested. |
| Daily reconciliation | Today's time displayed the fictional seed, recorded intervals and a gap. In attempted selection, **Confirm** and **Assign to…** stayed disabled. Confirmation and reassignment remain unverified (MS-024). | Untested. |
| Home Screen and Lock Screen widgets | Untested. | Untested. |
| Local Live Activities and Dynamic Island | Untested. | Untested. Dynamic Island is an iPhone hardware check. |
| App Intents and Shortcuts | Spotlight surfaced the app's Start work, Take a break and Resume actions. Intent execution and a Shortcuts run were not verified. | Untested. |

## Signing inventory and owner authorization

| Item | Debug value or requirement |
|---|---|
| Application target, explicit App ID | `ShopClock` · `com.cjccustomcarpentry.shopclock.demo` |
| Widget target, explicit App ID | `ShopClockWidgets` · `com.cjccustomcarpentry.shopclock.demo.widgets` |
| App Group for both App IDs | `group.com.cjccustomcarpentry.shopclock.demo` |
| Signed Keychain entitlement for both targets | `$(AppIdentifierPrefix)com.cjccustomcarpentry.shopclock.demo.shared`, with the actual prefix matching on both signed products |
| Push entitlement | `aps-environment=development` on the app. Debug uses local Live Activities and never registers a portal push token. An APNs provider key is unnecessary for demo installation. |
| Apple Development identity | Valid development certificate and its matching private key available in the local signing keychain for the owner's paid team |
| Development profiles | One iOS App Development profile for each explicit App ID. Both must authorize the shared group and access group, the selected identity and both device registrations. The app profile must authorize development push. |
| Apple Developer permissions | Account Holder or Admin for the manual development-profile creation route. Verify access to Certificates, Identifiers & Profiles for the owner's team before any resource changes. |

Device Hub listed a physical iPhone 15 Pro on iOS 18.7.8. The owner's physical iPad was not visible in that inventory. The Codex shell exposed zero valid code-signing identities and no matching demo profiles in the standard profile folders it could inspect. This does not settle what the owner's interactive Keychain, Xcode account or Apple Developer team already contains.

The preparation stops at existing-asset verification. If the identity, either demo App ID, the App Group association, either device registration, or either profile needs to be created or updated, obtain explicit owner authorization for the specific missing resources before taking action. Keep automatic signing off while inspecting available assets. No Apple Developer resources were changed in this session.

[Development provisioning profiles](https://developer.apple.com/help/account/provisioning-profiles/create-a-development-provisioning-profile/) · [Keychain access groups](https://developer.apple.com/documentation/Security/sharing-access-to-keychain-items-among-a-collection-of-apps)

### Owner-assisted physical installation

1. Connect the LiDAR-equipped iPhone and non-LiDAR iPad by USB, unlock each, and tap **Trust** if prompted for this Mac. In Xcode's run-destination menu choose **Manage Devices**, or open **Xcode → Open Developer Tool → Device Hub**, and verify both models and OS versions. Minimum supported OS is 17.
2. On each device, if Device Hub requests Developer Mode, use **Settings → Privacy & Security → Developer Mode**, enable it, restart, then confirm and enter the device passcode on the device. If the option is absent, initiate pairing with the Mac first.
3. Open **Xcode → Settings → Apple Accounts** and confirm the existing paid team. Review **Manage Certificates** for a usable Apple Development identity and use `/usr/bin/security find-identity -v -p codesigning` in ordinary Terminal to confirm the Mac can use it. Keep any identity values local. In the project editor, set **Signing & Capabilities** for both Debug targets to manual signing and select the matching existing development profiles. A team, certificate or profile lookup may be done without clicking **Register**, **Fix**, **Set Up**, or enabling automatic signing. Stop if Xcode reports a missing asset or entitlement.
4. Under **Product → Scheme → Edit Scheme → Run**, confirm **Debug**. Select the physical iPhone in the destination picker and choose **Product → Run**, then repeat for the iPad. Confirm the **Demo · fictional labor records** banner and enter `DEMO2026`. Use Sample Kitchen and Sample Mudroom exclusively.
5. On iPhone, open Workspace and confirm Scan is listed as planned on the LiDAR device. On the non-LiDAR iPad, verify the regular-width sidebar, resize to compact width and verify the tabs, and confirm Scan is absent. Run the Clock and offline checks from [the acceptance criteria](ACCEPTANCE-CRITERIA.md) on each device. In **Today**, record whether selecting a row enables Confirm or Assign, and verify the result after reopening the screen.
6. Add the Shop Clock Home Screen and Lock Screen widgets on supporting OS versions. Start the demo timer, go Home and lock the device, and check that the widgets and local Live Activity reflect the expected state. Check Dynamic Island on supported iPhone hardware. In Shortcuts add and run a Cabinet Studio Mobile action, such as Resume, and confirm the timer changed. Record individual results and any OS or hardware exclusions.

[Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device) · [Use Device Hub](https://developer.apple.com/documentation/xcode/interacting-with-your-app-in-device-hub)

## Production commissioning preparation

- Release retains app ID `com.cjccustomcarpentry.shopclock`, widget ID `com.cjccustomcarpentry.shopclock.widgets`, App Group `group.com.cjccustomcarpentry.shopclock`, Keychain access group `$(AppIdentifierPrefix)com.cjccustomcarpentry.shopclock.shared`, and `shopclock://`. The legacy app and candidate must be signed with compatible Team and App Identifier Prefix values. Check both signed entitlements and profiles before an in-place upgrade. Use a suitable build number for the installation path.
- Keep Shop Clock's existing one-time device pairing and bearer-token exchange under `/clock/api`. The token stays in the shared Keychain. Scope and revocation remain the responsibility of the existing authoritative service. Release's HTTPS hostname comes from the ignored `ios/Config/Portal.local.xcconfig`; a blank hostname leaves portal access disabled. No administrative keys belong in the build.
- Separately authorize an isolated non-production Clock service with fictional records for upgrade verification. Pair the earlier signed app there, queue time while offline, install the candidate over it and verify retained pairing and running state, ordered exactly-once queue replay, reconciliation, widget and intent behavior, and revocation/re-pair behavior.
- Under separate authorization, verify the matching APNs signing lane, app topic and signed entitlement, then test update/end and iOS 17.2+ push-to-start outside the foreground using the isolated service. Any live hostname, production push configuration, real labor entry, distribution or deployment requires separate approval.

[App ID prefix and Keychain continuity](https://developer.apple.com/library/archive/technotes/tn2311/)

No production service, customer record, or production APNs configuration was accessed. No physical-device test has passed in this session. M2 work remains deferred.
