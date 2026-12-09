# MS-034 · Cabinet Studio Lab simulator launch

Reviewed baseline `ed157740f3568ff04c2ef56a2e32aafc196451a4`. Diagnostic branch `mobile/m3d11-launch-recovery`.

## What the comparison showed

- The older Lab rendered Projects on the same iPad (A16) simulator used for the blank Build 5 observation. The tested simulator bundles used the same iOS 27.1 SDK and iOS/iPadOS 27.0 runtimes. The isolated Build 5 identifier kept the comparison away from the installed baseline and its data.
- A native sample of the blank iPad process placed its main thread inside the idle UIKit event loop, reached through SwiftUI and `UIApplicationMain`. It was already past app entry, with no blocked application or Keychain frame in the sample.
- The same installed Build 5 binaries rendered after foregrounding them again in Device Hub. On iPad the process ID was unchanged from the blank-screen sample. Both iPhone and iPad displayed Projects. Build 5 retained the sync toolbar and both manual CSX entry points. iPhone also opened the Lab sync panel from Projects.
- A scratch Build 5 trace with all sync startup enabled independently recorded App initialization, scene evaluation, Projects evaluation and appearance, then completion or return of the credential lookup and coordinator restore. It rendered the iPad sidebar and detail pane. The unsigned/ad hoc simulator configuration reported the Keychain entitlement error in the sync sheet, while Projects and navigation were already usable. This does not verify credential storage on a signed physical installation.
- The observable failure was initial simulator foreground presentation through the Device Hub path. Bringing that same live iPad process to the foreground again restored rendering without an installation, process restart, credential change, or product code change. Evidence locates the failure at presentation, and does not establish the internal tooling trigger. A separate simulator experiment using manually injected entitlement data was refused by Device Hub and was excluded from positive evidence.

## Regression and signed build

The focused `ProjectIntegrationUITests/testColdLaunchProjectsAndLocalControls` exercises the normal integrated Projects root with an isolated, empty catalog. It waits for Projects, opens Lab sync and the local package browser, then terminates and launches a new process and checks the Projects controls again. This check needs no generated CSX resource. The existing visit regression still covers saved-project navigation after relaunch.

The first native iPhone run of the expanded check reached Projects on a fresh process, opened and dismissed Lab sync, and returned to Projects. XCTest then stopped because the scratch build lacked the generated sample CSX. The replacement cold-launch check is fixture-independent and builds successfully. Native Xcode controls stopped responding before the final runtime rerun and iPad run could be completed. Device Hub independently showed the normal Projects views on both simulator sizes, with the original iPad process and the instrumented iPad build. Only those observed checks are counted.

The consolidated Apple Development–signed Lab Build 5 is staged under the private `work/ms034/Signed Review` folder. The reviewed application executable and its Debug companion were compared byte for byte with the accepted signed M3-D.11 artifact. The staged copy passed strict recursive signature verification and declares both iPhone and iPad. The diagnostic branch changes testing and operating instructions. A speculative launch fix would produce a different physical binary without evidence that the existing one needs it.

For simulator commissioning, wait for installation to complete, launch from the simulator, and require visible Projects and a second navigation action before counting a pass. If the first frame stays blank, record it and move the app to the background then back to the foreground before comparing outcomes. Keep this observation separate from a verified process-cold launch. Use the focused regression on both simulator classes from native Xcode.

## W9 and physical commissioning

Reviewed Claude’s `sprint/ui-workspace` at `fb620be3b08cc47113238c281b7badad2499aa52`. W9 can keep the flagged manual CSX adapter, issued-base review and reference-scan overlay behind its planned `src/exchange/` port. Preserve the existing project and location identities, immutable issued bytes, exact-base approval and isolated archive. Network synchronization remains a later adapter behind that boundary. No desktop code or contract changed for this diagnosis.

The combined RoomPlan and isolated LAN session remains prepared in the [M3-D.11 commissioning checklist](M3D11-COMMISSIONING-HANDOFF.md#isolated-physical-acceptance). Physical installation requires review and renewed authorization. Physical launch, Keychain persistence, Local Network permission, owner approval and shared RoomPlan capture remain pending. No physical applications or data were changed.
