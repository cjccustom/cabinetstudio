# M3-D.3 desktop exchange and scan transfer

- Development branch `mobile/m3d3-exchange-workspace`
- Accepted baseline `db6d978d22a0fe0b7455d3975594ae25ff345854`

## Desktop operator workflow

Cabinet Studio Exchange is a standalone macOS utility. Its SwiftUI window and Node exchange engine are separate from the desktop product, so the future desktop redesign can reuse the engine. It requires macOS 14 or later, full Xcode for the local build, and Node.js 20 or later in a standard system location.

1. Double-click `mobile-exchange/desktop/Build-Exchange-Desk.command` once from the checked-out branch and open the resulting **Cabinet Studio Exchange.app** in that folder. Rebuild after changing the app or exchange engine.
2. Choose a private workspace folder for one project. Add rooms using property, floor and room names, or allow the first export to create the default location. Cabinet Studio supplies the project's saved ID. Exchange creates and persists its location IDs automatically. Use the same workspace for subsequent issues and approvals.
3. Use **Export packet folder** to verify an existing consultation outbox against its manifest. Alternatively, use **Export selected files** to select the saved design, issued proposal PDF and drawing PDF. With selected files, the reviewer is responsible for selecting the documents as issued. The adapter verifies the copied bytes in both modes. Select **Show issued CSX in Finder** for transfer to Lab.
4. Choose **Review visit return**, inspect the dated visit and attachments, then use **Approve and archive return**. The workspace finds the exact issued base by fingerprint and binds approval to the current archive state. Approved returns are retained separately from the design. Unchanged issue inputs reuse the existing issued CSX. Changes create a successor revision without modifying the older issue.

The desktop window supports room additions. Migration of earlier hand-mapped issues, room renames or moves, and direct integration into the main product remain separate tasks. Using an existing Cabinet Studio design with no permanent ID requires first saving it through Cabinet Studio. This utility never writes into the source design or proposal. Keep a separate workspace backup containing the identity registry, issued files and approved returns. The workspace is intended for local storage. If abnormal termination leaves an empty `.workspace-lock` or archive `.approval-lock` directory, verify that all exchange processes are closed before clearing it.

## Scan-only transfer

1. Import the exact issued project CSX on both devices. On the iPhone, open the imported project’s **Room scans**, capture and save in the intended rooms, then choose **Prepare scan transfer → Share scans to iPad**.
2. On the iPad, open the matching project, choose **Received room scans → Choose scan transfer from Files**, inspect the room list and tap **Approve scan import**. The inbox keeps original RoomPlan assets and revision history. It can also read compatible visit returns from the earlier workflow.

A scan transfer contains original scan assets and lineage. It does not contain visit notes, selections, annotated documents, photographs or a recorded visit. Export leaves the consultation draft open and does not mark scans as sent for a future visit. A later visit still includes its new scan revisions. The iPad inbox accepts that visit while deduplicating previously transferred revisions. Competing approvals share a project-scoped filesystem lock and recheck conflicts before publication. Older Lab builds cannot import the new direction.

## Combined geometry and document fidelity

A RoomPlan revision may declare an explicit continuous AR coordinate-space ID. Only multiple distinct rooms at the same property in the same declared space qualify for the combined preview. Lab verifies the original JSON on use, calls `StructureBuilder`, and presents a separately derived model. Existing individual captures have no shared-space tag and remain individual models. The capture controller still saves independent room sessions. Continuous-session capture, real tagged RoomPlan fixtures and hardware confirmation of spatial alignment remain outstanding. Validate sender identity before trusting shared-space declarations outside a controlled offline exchange. [Apple RoomPlan guidance](https://developer.apple.com/documentation/roomplan/scanning-the-rooms-of-a-single-structure)

Working copies of marked PDFs now redraw the original PDF content at the displayed crop size and overlay only rasterized ink. The editable PencilKit drawing and issued original are retained. The test verified searchable text, dimensions and ink rendering on a rotated and cropped synthetic page. Interactive PDF features, pre-existing annotations on marked pages, and physical Pencil alignment are still outside verified coverage. Imported JPEG, PNG, HEIC and HEIF originals may carry location metadata and are identified as such before adding the photo. Camera and unsupported imports still use capped, normalized JPEGs. Native HEIC picker behavior and full-resolution camera capture remain unverified.

## Independent verification

| Check | Result |
| --- | --- |
| `node --test mobile-exchange/adapter.test.mjs mobile-exchange/desktop/workspace.test.mjs` | Passed three tests. Verified both desktop export routes, stable project and location IDs across process restart, immutable issues, exact historical base, approval-token binding and duplicate protection. |
| `bash ios/Tests/check-meeting-basis.sh` | Passed targeted synthetic two-room export and native persistence checks. A scan-only transfer left the draft open. Two inbox instances previewed conflicting packages and exactly one approval published. Shared-space eligibility and duplicate handling passed. |
| `PDFInkOverlayCheck.swift` compiled with the production Core Graphics helper | Passed rotated crop, searchable text and rendered ink verification. |
| Lab on Xcode 27.1 | Debug Simulator build compiled and linked. The managed shell lacked CoreSimulator service access, so no new iPhone or iPad runtime pass is claimed. |
| Desktop utility | Compiled and linked locally. The workspace engine’s operator flow was exercised through its public operations against synthetic files. Native launch automation expired before the window could be inspected. |

Next checkpoint should exercise the desktop front end and the iPad share and picker route end to end in a simulator, then implement and validate continuous-session capture. No additional owner testing was requested. Existing installed apps, customer files, Claude’s QuickBooks branch and production were outside this milestone.
