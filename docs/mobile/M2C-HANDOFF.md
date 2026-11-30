# M2-C RoomPlan capture preparation

Assignment read from coordination commit `fbe069f769e1aed4345d0a7985c9df83550f58b0`. Implementation branch `mobile/m2c-roomplan-capture` starts at M2-B `1c768730b45d911c77feeee5fbf3495bc4e22a13`. The commit containing this handoff is the review checkpoint. M1g remains paused at `f9e9a5c53a2e74154d09d81579be0617ea958c87`.

## Delivered

- The Room Scans library pins a selected property, floor and room for capture. The adapter checks RoomPlan support and camera authorization, handles finish, cancel, interruption and errors, and saves only on explicit confirmation. Legacy import remains available on unsupported devices.
- Each native revision stores the serialized RoomPlan `CapturedRoom` JSON and its exported USDZ as separate, digest-checked assets. Normalized geometry keeps native identifiers, dimensions, coordinate transforms, polygon corners, curves and reported parent links. The archive retains prior revisions and legacy schema compatibility. Capture geometry remains estimated. Missing or unmatched opening parent links are flagged for review.
- Native review lists surfaces. Legacy plan review still represents openings by center markers. The archive is private and local. The archive detects missing or damaged payloads for referenced revisions. Full manifest integrity, backup and orphan cleanup remain open. RoomPlan's intermediate `CapturedRoomData` is used for processing. The serialized output is the resulting `CapturedRoom`.

## Verification

| Check | Result |
| --- | --- |
| `bash ios/Tests/check-room-scan.sh` | Passed against synthetic fixtures. Covers location rejection, capture lifecycle and stale callbacks, native geometry and parent links, separate original asset preservation, mixed legacy/native revision history, missing and corrupt assets, and the legacy scanner-export URL through the importer used by the Files callback. |
| Scratch XcodeGen project, Debug build for a generic arm64 iOS Simulator | Passed. App includes camera usage text. The working signed Xcode project was outside this build. |
| Scan source typecheck using the installed iPhoneOS SDK targeting arm64 iOS 17.0 | Passed. |
| Simulator runtime and Files follow-up | The isolated app launched on iPad (A16) and iPhone 18 Pro simulators. Reached Room Scans and opened the fictional property chooser on iPad. Simulator window/input errors (`noWindowsAvailable`, `cgWindowNotFound`) prevented selection of the destination and reaching the Files sheet on this pass. M2-B reached a blank system picker. Opening a file from an actual Files provider and exercising its security-scoped URL remain unverified. |

## Remaining acceptance gates

- In a functioning simulator or device UI, select a Files document, verify its archived original, and check the unsupported-device capture explanation.
- When a LiDAR device is available for RoomPlan commissioning, exercise camera allow and deny, capture and finish, cancellation, interruption and error recovery. Save and reopen a real capture and verify both original assets and geometry. Moving to the background during capture or processing abandons that attempt and requires a restart. Synthetic USDZ bytes exercise storage only.
- Physical Shop Clock commissioning and the iPad installation remain deferred. This work used fictional fixtures and simulator/SDK checks.
