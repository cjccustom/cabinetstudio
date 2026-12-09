# MS-034 · Cabinet Studio Lab simulator launch

Reviewed baseline `ed157740f3568ff04c2ef56a2e32aafc196451a4`. Diagnostic branch `mobile/m3d11-launch-recovery`.

## What the comparison showed

- The older Lab rendered Projects on the same iPad (A16) simulator used for the blank Build 5 observation. The tested simulator bundles used the same iOS 27.1 SDK and iOS/iPadOS 27.0 runtimes. The isolated Build 5 identifier kept the comparison away from the installed baseline and its data.
- A native sample of the blank iPad process placed its main thread inside the idle UIKit event loop, reached through SwiftUI and `UIApplicationMain`. It was already past app entry, with no blocked application or Keychain frame in the sample.
- The same installed Build 5 binaries rendered after foregrounding them again in Device Hub. On iPad the process ID was unchanged from the blank-screen sample. Both iPhone and iPad displayed Projects. Build 5 retained the sync toolbar and both manual CSX entry points. iPhone also opened the Lab sync panel from Projects.
- A scratch Build 5 trace with all sync startup enabled independently recorded App initialization, scene evaluation, Projects evaluation and appearance, then completion or return of the credential lookup and coordinator restore. It rendered the iPad sidebar and detail pane. The unsigned/ad hoc simulator configuration reported the Keychain entitlement error in the sync sheet, while Projects and navigation were already usable. This does not verify credential storage on a signed physical installation.
- A separately identified iPad control built from the same probe binary rendered only a static SwiftUI text label. It bypassed the Projects view, navigation state, credential loading and synchronization entirely. Device Hub still showed the blank initial foreground. The trace recorded app initialization, scene evaluation and the label’s appearance callback. The same process later displayed the label after the Device Hub window was brought back to the front. The original Lab and the minimal control independently recovered presentation in the same running processes. This isolates the failure to the Simulator/Device Hub foreground presentation path. The exact trigger within that path remains unconfirmed.

## Regression and signed build

The focused `ProjectIntegrationUITests/testColdLaunchProjectsAndLocalControls` exercises the normal integrated Projects root with an isolated, empty catalog. It waits for Projects, opens Lab sync and the local package browser, then terminates and launches a new process and checks the Projects controls again. This check needs no generated CSX resource. The existing visit regression still covers saved-project navigation after relaunch.

Native Xcode 27.1 ran the complete targeted regression against both simulators on December 9, 2026 Eastern. It used an isolated bundle identifier. In each run XCTest opened and dismissed Lab sync and the local package browser, terminated the app, then verified Projects and both controls after a fresh launch. Native result bundles recorded one pass, zero failures and zero skips per simulator.

| Simulator | Runtime | Result | Native result bundle start |
| --- | --- | --- | --- |
| iPad (A16) | iPadOS 27.0 | Passed | 17:37:51 EST |
| iPhone 18 Pro | iOS 27.0 | Passed | 17:40:32 EST |

Device Hub independently showed the compact iPhone Projects view and the two-pane iPad Projects view. The first exploratory iPhone test had stopped at a missing generated CSX fixture, after the launch and sync assertions. The completed runs use the fixture-independent regression above.

The consolidated Apple Development–signed Lab Build 5 is staged under the private `work/ms034/Signed Review` folder. The reviewed application executable and its Debug companion were compared byte for byte with the accepted signed M3-D.11 artifact. The staged copy passed strict recursive signature verification and declares both iPhone and iPad. Physical build preparation retained the accepted application sources and binary. The signed main executable SHA-256 is `f248e02724e6a528c5f5e18090ecd08cee5f02ccdcc0b418760bdc1021479455`. Simulator Keychain behavior does not establish persistence in that signed physical build.

Use native Xcode cold-launch verification for simulator acceptance. Require visible Projects and a working navigation action before counting a pass. For a Device Hub spot check, let installation finish and verify the simulator foreground from its Home Screen. If the first frame stays blank, record it and move the app to the background then back to the foreground before comparing outcomes. Keep this observation separate from a verified process-cold launch. Use the focused regression on both simulator classes from native Xcode.

## W9 and physical commissioning

Reviewed Claude’s `sprint/ui-workspace` at `fb620be3b08cc47113238c281b7badad2499aa52`. W9 can keep the flagged manual CSX adapter, issued-base review and reference-scan overlay behind its planned `src/exchange/` port. Preserve the existing project and location identities, immutable issued bytes, exact-base approval and isolated archive. Network synchronization remains a later adapter behind that boundary. No desktop code or contract changed for this diagnosis.

The combined RoomPlan and isolated LAN session remains prepared in the [M3-D.11 commissioning checklist](M3D11-COMMISSIONING-HANDOFF.md#isolated-physical-acceptance). Physical installation requires review and renewed authorization. Physical launch, Keychain persistence, Local Network permission, owner approval and shared RoomPlan capture remain pending. No physical applications or data were changed.
