# M3-D desktop/mobile project integration

Baseline `1d57c963229841b5856d560cdeb349967e8128f9`. Branch `mobile/m3d-project-integration`. Claude review and standalone commands are in the [v2 project exchange contract](PROJECT-EXCHANGE-V2.md). The desktop adapter is `mobile-exchange/adapter.mjs`. It uses Node’s standard library and writes to a separate return history.

The simulator Lab opens with an empty project catalog. An approved desktop package supplies the authoritative IDs, customer fields, room catalog, issued proposal, drawings, renderings and photographs. The older fixture catalog is available only to its existing simulator UI tests. The visit editor, room scan archive and draft safeguards are reused. The Lab records dated visits and exports the saved notes, selections, measurements, utilities, follow-ups, annotations and byte-exact scan originals. An annotation is a separate PDF tied to a specific issued revision. The current implementation adds typed page notes. Pencil drawing and importing already-marked PDF copies are outside this step.

`.csx` streams SHA-256-checked raw assets with a 128 MiB per-asset and 512 MiB per-package ceiling. App-folder import and OS document opening use the same approval path. The original iPhone simulator run displayed a blank Files sheet. The follow-up below covers the system picker and retains the in-app folder as an independent local route.

## Evidence

| Check | Result |
| --- | --- |
| iPhone 18 Pro, iOS 27.0 | `testMobileVisitReturn()` passed in 100.7 seconds. Approved a real desktop-generated project, saved notes, created an annotated PDF copy, added the fictional legacy scan to the imported room, recorded a dated visit and exported the file. |
| iPad (A16), iPadOS 27.0 | `testProjectImportAndMedia()` passed in 40.5 seconds. Verified approval, customer record, issued proposal, rendering and photograph. |
| Actual iPhone return on desktop | Preview made no archive write. Explicit approval added one visit, one scan and two attachments. Replay was a duplicate. The extracted scan JSON matched the original bytes. PDFKit found the saved typed note in the returned annotation copy. |
| Independent Swift and Node round trip | Passed approval, duplicate and immutable-issue conflict checks, structured selections and measurements with provenance, annotation linkage, and byte-exact synthetic RoomPlan JSON and USDZ. Both sides rejected modified attachment bytes. Both streamed a 26,219,389-byte synthetic package above the v1 ceiling. The size fixture exercises transport only. |
| Focused regressions | Room Scan and structured draft checks passed. |
| Files and app-folder fallback | The iPhone simulator displayed a blank native provider sheet. On iPad, `testAppFolderImport()` passed in 46.3 seconds. It selected the desktop-generated file in the app folder, checked the authoritative project ID in preview, approved the import and opened the customer record. That run ended before a selection in the system picker. See the follow-up below. |
| Physical LiDAR and production | Hardware capture, measurement accuracy, real data transport, integration into Claude’s desktop application and deployment are outside this simulator run. |

For native test reproduction, generate `M3D-Desktop-Sample.csx` with the documented adapter from the checked-in design and map. Place it in `ios/Unified/Documents` in a scratch copy before generating the project with `xcodegen generate --spec ios/unified.yml`. Native Xcode runs the focused `ProjectIntegrationUITests` on the indicated simulators. Build products and generated packages belong outside tracked source.

The consultation, Shop Clock and M3-C branches retain their prior checkpoints. All test data is fictional.


## System Files follow-up

Branch `mobile/m3d-files-import`, based on `706d793e75c604900a9082dddd6795ae3cd9ba17`. **Choose package from Files** now presents the SwiftUI system file importer filtered to Cabinet Studio’s registered `.csx` type. It passes the selected URL to the existing scoped validation, staging, preview and approval flow.

The focused native Xcode test uses a fictional desktop-generated package staged in the simulator’s local Files provider. It selects the file in the system picker, checks authoritative project ID `CSX-DEMO-912` in the preview, explicitly approves the import and opens the `Sample Carpenter` customer record. The 27.0 picker can initially show a white loading surface before Files becomes interactive. The test waits for Files controls before interacting.

| Simulator | `ProjectIntegrationUITests/testSystemFilesImport()` |
| --- | --- |
| iPhone 18 Pro, iOS 27.0 | Passed in 152.5 seconds. |
| iPad (A16), iPadOS 27.0 | Passed in 89.2 seconds. |

Only the local Files provider was exercised. iCloud Drive, third-party providers and launching the Lab from the standalone Files app were outside this verification. Physical devices, the desktop application and production were outside this run.
