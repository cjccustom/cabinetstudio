# Proposed desktop/mobile project exchange v2

For Claude’s review. This is a standalone offline integration alongside Consultation Exchange v1. It uses the v1 visit fields and provenance values. The desktop product stays outside this increment.

## Container

A single `.csx` file. Bytes are ASCII `CSX2\n`, then eight lowercase hexadecimal digits and LF giving the UTF-8 JSON manifest length, then exactly those JSON bytes, followed by each asset’s raw bytes in manifest order. The opening header is 14 bytes. Payload offsets are derived from that order and declared lengths. No compression, embedded file paths, URLs, extraction tree or base64 is required. Read sequentially and verify each SHA-256 over the exact bytes. Reject short or trailing content. Limits are 2 MiB for the manifest, 128 MiB per attachment, and 512 MiB per file. Both implementations stream 256 KiB chunks. The limits describe format acceptance. PDF rendering and creating an annotated copy also use native PDFKit resources.

## Manifest

- Header fields `format` (`cabinet-studio.project-exchange`), `version` (2), `direction`, `packageID`, `createdAt`, `project` (`authority`, `id`), `projectRevisionID`, optional `previousProjectRevisionID`, optional `snapshot`, and arrays `assets`, `visits`, `scans`. Dates use ISO 8601 UTC whole seconds. IDs are case-sensitive opaque ASCII tokens matching `[A-Za-z0-9._:-]{1,128}`. Empty optional values can be omitted or encoded as null.
- In `project` direction, the snapshot is `{ name, scope, phase, customer: { name, email?, phone? }, rooms: [{ location, propertyName, floorName, roomName }] }`. A location uses the exact `{propertyID, floorID, roomID}` tuple. The authority/project pair scopes all revisions. The adapter uses the design’s permanent `projectId` and requires the export map to match. The export map supplies stable project revisions, room IDs and explicitly approved files. The prototype does not transfer the entire design record.
- Each asset descriptor is `{id, title, role, mediaType, byteCount, sha256, sourceRevisionID?}`. Issued project roles are `proposal` and `drawings` (PDF) and `rendering` and `photograph` (PNG or JPEG). Each issued document ID denotes one immutable issue. A later issue uses an unused ID. Asset IDs and titles never become extraction paths. Desktop owns the issued files and their revision IDs.
- In `visitReturn` direction, `projectRevisionID` is the issued base. The snapshot and predecessor are absent. `visits` uses [v1 visit records](CONSULTATION-EXCHANGE-V1.md). The return carries dated visits, notes, decisions, selections, measurements, utility locations and follow-ups. M3-D.1 returns include optional `issuedFingerprint`, the SHA-256 of the original issued manifest bytes. When present, desktop requires this value to match the verified issued package exactly. Older returns may omit it. The receiver checks exact issued document references and room tuples in the base snapshot.
- A returned scan is `{scanID, revisionID, previousRevisionID?, location, recordedAt, format, standing, jsonAssetID, usdzAssetID?}`. Legacy requires a `scanJSON` attachment. RoomPlan requires both `scanJSON` and `scanUSDZ` (`application/json` and `model/vnd.usdz+zip`). Each original asset has exactly one scan owner in the package. Keep `standing: "estimated"`. Manual verification applies only to the relevant field measurement. Raw capture assets stay separate from any approved design geometry.
- An `annotatedPDF` attachment is a distinct working copy with its own ID. `sourceRevisionID` must identify an issued proposal or drawing in the base package. The source may also be an issued rendering on adapters with the M3-D.1 extension. PencilKit ink stays editable locally. Exported PDF copies of issued PDFs draw the underlying page separately and embed the ink overlay. Rendering-derived copies still flatten the image and ink. An optional typed note is attached to the first page. Issued bytes stay immutable.

- A site photograph is a `photograph` return attachment indexed by optional `sitePhotos` rows with `assetID`, `visitID`, exact `location` tuple and `recordedAt`. Each photograph is owned by one visit and has exactly one row. Photos imports preserve JPEG, PNG, HEIC and HEIF bytes, including metadata, when supplied in those formats. The camera now writes a full-dimensions JPEG from the native picker image. Unsupported Photos representations still use a normalized JPEG capped at 2,800 pixels on the longest edge. Desktop verifies the visit link, exact room tuple, size and attachment hash.
- Later scan returns carry only new scan revisions, with the existing predecessor ID. Review and approve earlier returns first. The desktop archive supplies predecessor history, while mobile keeps all source scans and can re-export previous returns.
- The container and legacy v2 packages remain readable by the updated adapter. Receivers should advertise support for site photographs and rendering-derived PDFs before using those additions. Earlier adapters cannot consume these records. The existing standalone adapter is the reference implementation.

## Approval and conflicts

Mobile previews a staged, checksum-checked package and requires approval. The first import establishes the local project association through that human approval. Hashes show integrity, and sender identity requires a separate trust mechanism. Later project revisions must link to the current issued head and retain existing room tuples. Duplicate revisions, reuse of an issued asset ID with different content, package-ID collisions and stale previews are handled before publishing. Approved issued packages are retained. Labels may change without changing project or room identifiers.

Desktop review validates the returned envelope against the exact issued base and compares stable IDs to its local history. Review returns an `approvalToken` binding the issued and returned package fingerprints, the archive path and its verified package inventory. Approval recomputes the token and runs the conflict checks under the archive lock. Use a fresh review after any input or archive change, including after another approval. The legacy package `fingerprint` remains an informational manifest digest. Competing roots, missing or divergent predecessors, cycles and changed content under a known ID block publication. A duplicate adds nothing. Approval adds a separate archive package. It does not alter the design, original issued documents, terms, pricing, or geometry. An interrupted approval may leave the archive-specific `.approval-lock` directory. Check that no adapter process is active before clearing that empty directory.

## Standalone usage

For export from the existing desktop consultation packet producer and native iPad scan return review, follow the [M3-D.2B exchange workflow](M3D2B-DESKTOP-INTEGRATION.md). The container format stays at v2.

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

Copy the return to the working directory and review it. Read the details and use the `approvalToken` returned by that review to approve. Asset extraction verifies the selected raw content again and refuses an existing destination path.

```sh
node mobile-exchange/adapter.mjs review issued.csx visit.csx return-history
node mobile-exchange/adapter.mjs approve issued.csx visit.csx return-history APPROVAL_TOKEN
node mobile-exchange/adapter.mjs extract visit.csx ASSET_ID output.pdf
```

Claude’s integration points are the allowlisted project/export-map adapter and the review-only return path. Agree the real authority namespace, approved PII subset, project/room catalog and issuer before enabling any application integration. All M3-D activity is local and synthetic. Standalone approval has no connection to the Desktop app, QuickBooks, Shop Clock or other production services.


## Sender authentication before synchronization

Package hashes and the local review token bind bytes and review state. They provide no sender identity. Before any network integration, agree on an authenticated organization identity and project-scoped authorization for issuers and submitters. The service should verify a versioned signature over direction, schema and capability version, authority and project IDs, issued base fingerprint, package ID, UTC timestamp and the verified manifest digest. The digest already commits to the attachment lengths and hashes. Bind signer and key ID to the authenticated organization account or enrolled device, with rotation, revocation and an audit trail. Authorize issuer keys for outgoing issued data and reviewer roles for inbound approval. Reject unknown or revoked keys and mismatched organization, project, base and role. Use TLS, record signer and reviewer identity, and maintain replay protection keyed by organization, project and package ID while retaining stable nested record IDs. Treat legacy unsigned packages as manual, offline exchange only. No keys, accounts, or synchronization services are configured by this change.

## M3-D.3 scan-only transfer and coordinate spaces

The `scanTransfer` direction uses the existing CSX2 container. It requires an exact `issuedFingerprint`, one or more RoomPlan revisions and only original scan assets. Legacy revisions may accompany RoomPlan when they are needed for lineage. The project snapshot, previous issued revision, visits and photographs are absent or empty as appropriate. Desktop `verify` recognizes the direction. Desktop visit review requires a recorded visit return.

An optional scan `captureSpace` has `id` and `method: "continuousARSession"`. The producer must use the same ID only for captures known to share one uninterrupted AR coordinate system. Independently captured or legacy scans omit it. A shared-space group must contain distinct rooms at a single property. Derived geometry receives no measurement approval and never replaces the captured originals. Older applications may reject the new direction or unsupported photograph encodings. See the [desktop workflow and verification evidence](M3D3-EXCHANGE-WORKSPACE.md).

## M3-D.4 verified capture spaces and room relocation

To qualify for automatic grouping, a RoomPlan `captureSpace` requires `verification: "continuousTrackingV1"` alongside `id` and `method: "continuousARSession"`. The mobile producer only emits this value after local AR continuity checks. A missing verification marker remains valid archival metadata and does not qualify for combination. Checksums and the producer marker are not proof of sender identity. Floor layers come from exact issued floor IDs.

An issued room entry may have `retired: true`. Relocating a stable room ID retains the old tuple and appends or reactivates the destination tuple. There is exactly one active location for each room ID in an alias-enabled issue. Historical tuples continue to resolve recorded visits and scans. Receivers that support relocation present retired aliases for historical review rather than new capture. See the [operator workflow and test evidence](M3D4-CONTINUOUS-ROOMPLAN.md).

## M3-D.5 delegate-observed capture and consolidated return

A RoomPlan `captureSpace.verification` of `delegateObservedV2` indicates that Lab owned the tracking observer and retained observable continuity on the same ARSession while preparing the capture. Older `continuousTrackingV1` records can form single-floor previews. Floor labels and IDs remain organizational metadata. Neither marker establishes measured cross-floor alignment. A visit return may carry approved received scans for its exact issued base, with unchanged capture IDs, metadata and bytes. See the [M3-D.5 handoff](M3D5-INTEGRATION-VERIFICATION.md) and [authenticated sync design](AUTHENTICATED-CONSULTATION-SYNC.md).
