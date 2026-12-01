# M3-D.1 consultation usability and exchange integrity

Baseline `8ead72fe2e9b8ed5c5c1468e0432b755870c47ca`. Work is limited to the simulator Lab and the standalone adapter.

- Open an issued proposal, drawing or rendering and use **Annotate copy** for native PencilKit touch or Pencil input. Draw or erase, move between PDF pages, and save an annotated PDF for the return. Ink recovers locally when you reopen the current meeting. The original is independently checksum-verified before viewing and stays immutable. [Apple PencilKit documentation](https://developer.apple.com/documentation/pencilkit/pkcanvasview)
- In **Site photographs**, choose an authoritative property, floor and room, then take a photograph or choose one from Photos. Accepted images are written atomically as normalized JPEGs. The current meeting and recorded visit both display the location and local image.
- **Edit visit draft** resumes one offline meeting per project. Notes and structured edits are written to a recovery snapshot as you work. **Save draft** validates the fields. **Record visit return** also validates and records the active meeting once. **Start separate visit** explicitly creates another identity and carries unfinished follow-ups and pending selections forward.
- On regular-width iPad, the workspace menu opens specific meeting sections, issued files, photographs or scans from the project pane. Recorded visits display read-only notes, selections, measurements, utilities, follow-ups and photos. The export is a dated CSX package with explicit room and visit references.
- Returns include new scan revisions once. Earlier CSX returns remain exportable, and original room captures and revisions remain in the scan library. Startup discards abandoned staging and prunes rebuildable attachment cache files. A modified cached copy is regenerated from the verified source package or rejected if the source is damaged.

The [desktop/mobile contract](PROJECT-EXCHANGE-V2.md) describes the additive fields, sender authentication requirements and the changed approval token. For Claude’s integration, retain the exact issued CSX and apply visit returns in predecessor order. Use the updated standalone adapter. No application code for desktop was changed.

## Verification

| Check | Observed result |
| --- | --- |
| iPhone 18 Pro, iOS 27.0 | End-to-end test passed in 229.3 seconds. |
| iPad (A16), iPadOS 27.0 | End-to-end test passed in 245.1 seconds. |
| Desktop approval | Actual simulator returns reviewed and explicitly approved. Replay reported duplicate. The first return contained three marked PDFs, one room-linked JPEG and one byte-exact original scan JSON. A distinct second visit from each simulator omitted the previously packaged scan. Rendering the three extracted PDFs confirmed visible red ink. The issued package still matched the input bytes. |

Run `node --test mobile-exchange/adapter.test.mjs` for the desktop review and archive checks. The test changes the issued base, returned package, and archive after a review, then checks that the fresh review and explicit approval succeed and replay is a duplicate.

For simulator reproduction, use XcodeGen with `ios/unified.yml` and the desktop-generated fixture setup in [M3-D](M3D-HANDOFF.md). Run `ProjectIntegrationUITests/testMobileVisitReturn()` on iPhone 18 Pro and iPad (A16), both on 27.0. The test uses a synthetic photograph through the local normalization and storage path, plus an existing fictional room scan.

A focused host check verified same-length cached byte corruption was repaired from the approved CSX, partial structured edits survived a store restart, duplicate meeting recording was blocked, and open follow-ups and new scan revisions were handled across visits. The host check used a synthetic scan provider.

## Remaining limitations

- The simulator exercises touch input and fictional image ingestion. Apple Pencil hardware, the camera, access to the system Photos library and actual RoomPlan capture await hardware verification.
- One meeting per project can be in progress. Recorded history is read-only. Marked PDF pages are rasterized in the exported copy. Local editable ink and the complete issued originals are retained.
- Project and visit packages are transferred manually. Sender identity, application-to-application synchronization and production activation require separate integration.
