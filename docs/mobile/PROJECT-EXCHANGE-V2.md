# Proposed desktop/mobile project exchange v2

For Claude’s review. This is a standalone offline integration alongside Consultation Exchange v1. It uses the v1 visit fields and provenance values. The desktop product stays outside this increment.

## Container

A single `.csx` file. Bytes are ASCII `CSX2\n`, then eight lowercase hexadecimal digits and LF giving the UTF-8 JSON manifest length, then exactly those JSON bytes, followed by each asset’s raw bytes in manifest order. The opening header is 14 bytes. Payload offsets are derived from that order and declared lengths. No compression, embedded file paths, URLs, extraction tree or base64 is required. Read sequentially and verify each SHA-256 over the exact bytes. Reject short or trailing content. Limits are 2 MiB for the manifest, 128 MiB per attachment, and 512 MiB per file. Both implementations stream 256 KiB chunks. The limits describe format acceptance. PDF rendering and creating an annotated copy also use native PDFKit resources.

## Manifest

- Header fields `format` (`cabinet-studio.project-exchange`), `version` (2), `direction`, `packageID`, `createdAt`, `project` (`authority`, `id`), `projectRevisionID`, optional `previousProjectRevisionID`, optional `snapshot`, and arrays `assets`, `visits`, `scans`. Dates use ISO 8601 UTC whole seconds. IDs are case-sensitive opaque ASCII tokens matching `[A-Za-z0-9._:-]{1,128}`. Empty optional values can be omitted or encoded as null.
- In `project` direction, the snapshot is `{ name, scope, phase, customer: { name, email?, phone? }, rooms: [{ location, propertyName, floorName, roomName }] }`. A location uses the exact `{propertyID, floorID, roomID}` tuple. The authority/project pair scopes all revisions. The adapter uses the design’s permanent `projectId` and requires the export map to match. The export map supplies stable project revisions, room IDs and explicitly approved files. The prototype does not transfer the entire design record.
- Each asset descriptor is `{id, title, role, mediaType, byteCount, sha256, sourceRevisionID?}`. Issued project roles are `proposal` and `drawings` (PDF) and `rendering` and `photograph` (PNG or JPEG). Each issued document ID denotes one immutable issue. A later issue uses an unused ID. Asset IDs and titles never become extraction paths. Desktop owns the issued files and their revision IDs.
- In `visitReturn` direction, `projectRevisionID` is the issued base. The snapshot and predecessor are absent. `visits` uses [v1 visit records](CONSULTATION-EXCHANGE-V1.md). The return carries dated visits, notes, decisions, selections, measurements, utility locations and follow-ups. The receiver checks exact issued document references and room tuples in the base snapshot.
- A returned scan is `{scanID, revisionID, previousRevisionID?, location, recordedAt, format, standing, jsonAssetID, usdzAssetID?}`. Legacy requires a `scanJSON` attachment. RoomPlan requires both `scanJSON` and `scanUSDZ` (`application/json` and `model/vnd.usdz+zip`). Each original asset has exactly one scan owner in the package. Keep `standing: "estimated"`. Manual verification applies only to the relevant field measurement. Raw capture assets stay separate from any approved design geometry.
- An `annotatedPDF` attachment is a distinct working copy with its own ID. `sourceRevisionID` must identify an issued proposal or drawing in the base package. The Lab can add a page note to a separate copy. Native Pencil drawing and intake of externally marked-up working copies are outside this foundation.

## Approval and conflicts

Mobile previews a staged, checksum-checked package and requires approval. The first import establishes the local project association through that human approval. Hashes show integrity, and sender identity requires a separate trust mechanism. Later project revisions must link to the current issued head and retain existing room tuples. Duplicate revisions, reuse of an issued asset ID with different content, package-ID collisions and stale previews are handled before publishing. Approved issued packages are retained. Labels may change without changing project or room identifiers.

Desktop review validates the returned envelope against the exact issued base and compares stable IDs to its local history. The approval command receives a review fingerprint and checks the input and local conflicts again under an archive lock. Competing roots, missing or divergent predecessors, cycles and changed content under a known ID block publication. A duplicate adds nothing. Approval adds a separate archive package. It does not alter the design, original issued documents, terms, pricing, or geometry. An interrupted approval may leave the archive-specific `.approval-lock` directory. Check that no adapter process is active before clearing that empty directory.

## Standalone usage

Run with Node.js 20+ from the repo root. Use a fresh local working directory and synthetic files.

```sh
mkdir -p /tmp/cabinet-exchange-demo
node mobile-exchange/adapter.mjs pack \\
  mobile-exchange/fixtures/cabinet-studio-design.json \\
  mobile-exchange/fixtures/desktop-export-map.json \\
  /tmp/cabinet-exchange-demo/issued.csx
node mobile-exchange/adapter.mjs verify /tmp/cabinet-exchange-demo/issued.csx
```

In the simulator Lab’s **Projects**, use **Choose package from Files** to open the system picker and select a `.csx` package. The Lab registers the `.csx` type and accepts files opened from Files as well. If the provider picker is blank, copy the package into **On My iPhone/iPad → Cabinet Studio Lab → Consultation Packages** and select **Choose from app folder**. Approve the preview, open the imported project, and edit and save the visit. **Annotate copy** creates a separate PDF. **Room scans** uses the selected imported property, floor and room. **Record visit return** sets the visit date and snapshots the saved draft, current scan revisions and current-base annotated copies. **Export visit** saves a copy to the same local folder.

Copy the return to the working directory and review it. Read the details and use the fingerprint returned by that review to approve. Asset extraction verifies the selected raw content again and refuses an existing destination path.

```sh
node mobile-exchange/adapter.mjs review issued.csx visit.csx return-history
node mobile-exchange/adapter.mjs approve issued.csx visit.csx return-history REVIEW_FINGERPRINT
node mobile-exchange/adapter.mjs extract visit.csx ASSET_ID output.pdf
```

Claude’s integration points are the allowlisted project/export-map adapter and the review-only return path. Agree the real authority namespace, approved PII subset, project/room catalog and issuer before enabling any application integration. All M3-D activity is local and synthetic. Standalone approval has no connection to the Desktop app, QuickBooks, Shop Clock or other production services.
