# M3-D.2B desktop/mobile exchange handoff

**Branch** `mobile/m3d2b-desktop-exchange`
**Accepted baseline** `2798ec17f92e1f88a754f1583451262fde59b93f`
**Desktop producer inspected** `sprint/consultation-ready` at `166fb0fb3919491c6f8f708cd5dfa33c31bf366e`

## Desktop export and review

1. Run the existing `scripts/consultation-packet.ts` producer on the desktop branch to create an offline packet from the saved design and the sent proposal HTML. Use a private local folder. For development, use synthetic data.
2. Keep a copy of the [example export map](../../mobile-exchange/fixtures/desktop-export-map.json) beside the local issue record. Match its `projectID` to the persistent design `projectId`. Choose the authoritative organization namespace and stable property, floor and room IDs. Use new project and package revision IDs for a subsequent issue and set `previousProjectRevisionID` to the prior issued head. Keep an attachment ID only while its descriptor and bytes remain identical.
3. Set the proposal asset path to `1 Proposal v1 as sent.pdf` and the drawings asset path to `2 Drawings.pdf`. The map paths resolve from the producer outbox. Remove sample-only assets from the map. Optional mapped files need an allowed CSX role and a matching outbox manifest entry. Keep the original sent HTML, raw design backup, outbox manifest, approved map and exact generated CSX in the local issue archive. Reuse that CSX for subsequent installs or transfers because regenerated PDFs and manifests can differ.
4. Export and verify from the mobile integration checkout. Import the issue in Lab and approve its project preview. Record and export the dated visit when ready. Review the returned file against the exact issued CSX retained in step 3. Read the visit fields, room IDs, estimated scan provenance and attachment inventory in the review output. Approve using the token from that review. The review archive is append-only and independent of the desktop design.

```sh
node mobile-exchange/adapter.mjs pack-consultation ./packet ./issue-map.json ./issued.csx
node mobile-exchange/adapter.mjs verify ./issued.csx
node mobile-exchange/adapter.mjs review ./issued.csx ./visit.csx ./return-history
node mobile-exchange/adapter.mjs approve ./issued.csx ./visit.csx ./return-history APPROVAL_TOKEN
```

The adapter verifies the producer's original HTML and design checksums and preserves each mapped PDF byte for byte. Package validation also verifies payloads, exact issued and room references, and revision histories. Desktop approval binds the return and issued fingerprints to the reviewed archive contents. A changed archive requires a fresh review. Checksums detect corruption. They carry no sender identity. The standalone workflow has no desktop in-app buttons and writes only exchange files and the local approval archive. Connecting the workflow inside the desktop UI requires an isolated integration branch and agreement on authoritative identity and review permissions.

## Native iPad scan review

- Import the exact issued CSX on both devices. On the iPhone, associate each RoomPlan capture with its real room in the imported project. Once ready to close that local visit, choose **Record visit return**, then **Export visit** under Visit history. Transfer the single `visit-*.csx` file to the iPad.
- On the iPad, open the matching project and choose **Received room scans → Choose scan return from Files**. Review the issued revision, visit date and room list, then tap **Approve scan return**. Open a room inside Lab to see its capture revision, estimated provenance, decoded surface counts and **View 3D model** via native Quick Look. The original RoomPlan JSON can be shared. The approved package and its attachment bytes are available offline.
- The inbox preserves imported packets separately from locally captured scans and editable visit drafts. Identical replays add nothing. A reused visit or changed scan revision is rejected. Later scan revisions may need their earlier return imported first. Use the original iPhone return for desktop review. The iPad’s own visit return publishes its own local work. Cross-device draft editing and scan-only transfer are follow-ups.

### Combined geometry

Rooms now share authoritative project, property and floor associations and retain independent capture and revision IDs. Those identifiers define grouping. Native RoomPlan merge requires captures in a shared AR coordinate space. Future work should collect rooms under a continuous AR session or verified relocalization, record the session ID and coordinate-space provenance, and use Apple’s `StructureBuilder` only for eligible captures. Validate missing rooms, mixed spaces and retained originals before exporting a separately identified derived structure. Existing independent JSON/USDZ captures stay reviewable individually. A room label or a matching floor ID supplies no alignment. [Apple RoomPlan multi-room guidance](https://developer.apple.com/documentation/roomplan/scanning-the-rooms-of-a-single-structure)

## Independent evidence

| Check | Result |
| --- | --- |
| `node --test mobile-exchange/adapter.test.mjs` | Passed. Exact producer-format PDF bytes, changed sent HTML and PDF rejection, authoritative project mismatch, and approval-token and replay checks. |
| `bash ios/Tests/check-meeting-basis.sh` | Passed. Synthetic producer-shaped issue through Swift project intake, pinned visit, two-room export, native inbox approval and offline storage reopen, wrong/missing basis and damaged input rejection, cache repair, and desktop archive approval. Visit notes, annotated copies, JPEG, PNG and original scan payloads survived byte for byte where applicable. |
| Xcode 27.1, Lab Debug Simulator | Built and linked for arm64 and x86_64. The iPhoneOS Swift source type check also passed. |
| New iPhone/iPad runtime | Unverified. The shell could not connect to CoreSimulator. Native Xcode opened the scratch project, but its run destination and runtime were unavailable through the automation surface. |
| Actual desktop producer rendering | Unverified in this run. The producer bundled successfully. Chromium exited at launch in the managed shell. The integration tests use the producer’s manifest format and synthetic PDF bytes. |
| New physical-device build, RoomPlan decode/Quick Look rendering and measurement accuracy | Unverified. Tests used synthetic scan bytes and validate storage and provenance. Earlier build 2 physical results remain recorded under M3-D.2A. |

## Remaining work

- Original JPEG and PNG bytes supplied by Photos can now travel through the visit return. Embedded metadata, including location if present, may travel with them. Camera and unsupported imports still use a normalized JPEG. MS-033 remains open for native full-resolution capture, HEIC support and a reviewed privacy/export policy.
- Marked PDF pages still flatten on export. MS-032 remains open for searchable text and vector preservation, plus rotated-page and crop alignment tests. Issued originals retain their bytes. Recorded visit amendments remain tracked in MS-031.
- Next milestone should add a local desktop review surface and a targeted simulator run of the iPad picker and native scan viewer, then validate shared-coordinate capture using a synthetic or vendor-supplied room set. The revised testing policy applies. Batch any later hardware-only acceptance into one brief workflow.
