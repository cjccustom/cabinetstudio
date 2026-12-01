# M3-B interactive consultation workspace

Baseline `b3da638e483b72dd94bbdcfd59164c35b3277981`. Branch `mobile/m3b-consultation-workspace`. Cabinet Studio Lab is a separate simulator target. The physical Cabinet Consult and Shop Clock installations and the corresponding branch checkpoints were preserved.

## Delivered

- Consultation opens the selected fictional project’s issued proposal and drawings as read-only local PDFs. The discussion and decisions, customer selections, field measurements, room-specific utility locations, and follow-ups stay in a separate editable visit draft. Saving is explicit. Saved drafts reopen offline.
- Drafts use versioned project-scoped storage, atomic writes, conflict detection across scenes, and a read fallback for the foundation’s plain-text notes. Unreadable files are preserved. Units are explicit. Field measurements default to estimated and can be recorded as tape-verified or laser-verified. Saving a verified field entry does not change scan provenance.
- Room Scans runs the existing capture, revision review and export flows through a project-scoped library. Property, floor and room must be selected explicitly. Each archive retains original JSON and USDZ for native captures and the original source file for legacy imports. A bundled fictional legacy scan exercises the review workflow without LiDAR.
- The simulator target includes neither Shop Clock service code nor production consultation or project connectors. No physical installation, deployment, merge or production data access.

## Desktop and mobile exchange requirements

| Area | Requirements before any exchange ships |
| --- | --- |
| Identity | Use desktop-issued stable project and property/floor/room IDs. Map and preview unmatched references explicitly. Never infer identity from a name, path or cabinet dimensions. Lab fixture IDs are local. |
| Issued packet | Carry an immutable issued proposal ID and revision, an ordered document manifest, media types, byte lengths and hashes. Preserve proposal and drawing bytes. Reject missing or mismatched required assets. Keep issued material read-only and store any annotated copy separately. |
| Visit draft | Include a schema version, draft ID and revision, base project and packet revisions, and stable entry IDs for decisions, selections, measurements, utilities and follow-ups. Carry measurement units, method and verification provenance. Validate values and accept changes only after explicit review. |
| Scan | Carry revision and parent IDs, location IDs, original RoomPlan JSON and USDZ as separate checksum-addressed attachments, and normalized geometry with source units, coordinate transforms and reported relationships. Preserve estimated standing. Keep the original legacy file when present. |
| Import, privacy and conflicts | Validate schema and hashes before making changes. Provide a dry-run preview of proposed additions and conflicts. Make retry safe using stable IDs and content hashes. Preserve current records on failed validation. Require approved routing and project-level authorization before transporting customer files. |

The existing desktop PDF packet and Files/Pencil workflow stays available. This milestone does not define a shipped interchange schema, run live synchronization, recalculate issued pricing, or apply scan geometry to a design.

## Verification

| Check | Result |
| --- | --- |
| Focused Swift draft checks | Passed. Covers every structured record type, b3 plain-text fallback, estimated and manually verified values, per-project isolation, invalid cross-room and nonfinite values, stale writes and corrupt file preservation. |
| `bash ios/Tests/check-room-scan.sh` | Four groups passed. Covers room scoping, legacy originals, separate digest-checked RoomPlan JSON/USDZ, revision history and capture lifecycle. |
| Simulator arm64 build for testing | Passed for the initial and revised draft form. |
| iPhone 18 Pro, iOS 27.0 | Both UI tests passed on the first revision. Confirmed project switching, proposal and drawing navigation, draft save and reopen after relaunch, cross-project separation, required room selection and reopening the estimated example scan. |
| iPad (A16), iPadOS 27.0 | Passed. The earlier run verified the regular sidebar, project switching, PDFs and room-scoped scan review. On December 1 the targeted `testDraftReopensAfterRelaunch()` passed in 121.0 seconds with no issues. The test entered both notes, tapped Save and observed confirmation, terminated and relaunched the app, reopened both exact values, and confirmed the other project had no saved draft. |
| Physical LiDAR and new-build accuracy | Hardware capture and measurement accuracy are outside this simulator verification. The consultation checkpoint retains the owner’s previous physical observations, and scans remain estimated. |

XCTest attaches project, proposal, draft and scan screenshots when the respective assertions reach those steps. The passing iPad retest attached `iPad-saved-visit-draft.png` after reopening the saved draft. Native Xcode ran the tests. The Codex shell could not connect to CoreSimulator. XCTest used local fixture data. The per-project persistence check terminates and relaunches the app, and does not require a network service.

Generate the project using `xcodegen generate --spec ios/unified.yml`. In native Xcode choose the **CabinetStudioLab** scheme and an iPhone or iPad **simulator**, then run **Product → Test**. To repeat only draft persistence, run `testDraftReopensAfterRelaunch()` from the Test navigator with the iPad simulator selected.

### iPad draft persistence closeout

The floating iPad draft sheet did not register Save reliably during simulator testing with the software keyboard open. The regular-width workspace now presents the same editor full screen. The persistence test runs separately from document navigation and uses a unique local Application Support folder that survives relaunch. Compact navigation continues to use its existing editor sheet.
