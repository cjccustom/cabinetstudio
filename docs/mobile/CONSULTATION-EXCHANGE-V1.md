# Proposed consultation exchange v1

For review with Claude. The contract is for manually exchanged offline files. Desktop imports, production sync, pairing, and deployment are outside M3-C.

## Wire format

One UTF-8 JSON object, with a `.json` extension. Use the literal `format: "cabinet-studio.consultation"` and integer `version: 1`. All fields below are required unless marked optional. Omit optional fields or use JSON null. Emit ISO 8601 UTC dates with whole seconds, such as `2026-11-30T17:00:00Z`, and standard padded base64 for binary bytes. Treat object key order as insignificant. Publishers should emit each object key once. No ZIP extraction, external asset URLs or filesystem paths are involved.

- Envelope fields: `format`, `version`, `packageID`, `createdAt`, `project`, `documents[]`, `visits[]`, `scans[]`.
- `project` has `authority` and `id`. The receiving application supplies a trusted selected project and the full set of allowed property/floor/room tuples from its local project catalog. All comparisons are exact and case-sensitive. A name, matching room ID in another floor, or an asserted package label cannot establish identity. Mobile test fixtures supply an explicit adapter. Desktop should supply its authoritative IDs through its own adapter and agree the production namespace before any integration.
- All identifiers are opaque ASCII tokens, 1–128 bytes, using letters, digits, dot, colon, underscore and hyphen. A `location` is an object with `propertyID`, `floorID`, `roomID`. No ID is used as an imported filesystem name.
- An asset is `{mediaType, byteCount, sha256, bytes}`. The length and lowercase 64-digit SHA-256 describe the decoded original bytes. The receiver verifies both before preview and accepts only the declared media types used by the corresponding record. SHA-256 validates byte integrity. Sender authentication and transport authorization require a separate contract.

| Record | Fields and ownership |
| --- | --- |
| Issued document | `documentID`, `revisionID`, `issuedAt`, `kind` (`proposal` or `drawings`), `title`, `asset` (`application/pdf`). A revision is immutable. New issue means a new revision ID. Desktop owns issued proposal identity and bytes. Keep annotated working copies separate. |
| Visit | `visitID`, `revisionID`, optional `previousRevisionID`, `visitedAt`, `recordedAt`, `issuedDocumentRevisionIDs[]`, `discussion`, `decisions`, `selections[]`, `measurements[]`, `utilities[]`, `followUps[]`. A revision preserves the original visit date and references exact issued revisions. Visit time must be at or before record time. |
| Selection | `id`, `item`, `choice`, `status` (`proposed`, `selected`, `deferred`). These describe the visit and do not amend issued pricing. |
| Measurement | `id`, `location`, `label`, positive finite numeric `value`, `unit` (`in` or `mm`), `provenance` (`estimated`, `tapeVerified` or `laserVerified`). Preserve the source unit and recorded value. A manual verification applies to that field entry only. |
| Utility | `id`, `location`, `kind` (`electrical`, `plumbing`, `ventilation`, `gas`, `other`), `description`. |
| Follow-up | `id`, `action`, `owner`, `completed` (boolean). |
| Scan | `scanID`, `revisionID`, optional `previousRevisionID`, `location`, `recordedAt`, `format` (`roomPlan` or `legacy`), `standing` (always `estimated`), `originalJSON` (`application/json`), optional `usdz` (`model/vnd.usdz+zip`). RoomPlan requires separate JSON and USDZ. Legacy uses original JSON only. No geometry write-back occurs as part of import. |

Within a project, IDs for revisions are unique within their respective document, visit and scan record types. Entry IDs are unique in a visit revision across all four entry lists. A visit or scan has one root and at most one successor per revision. A predecessor must belong to the same series, share the same visit date or scan location, and have a record date no later than the successor. References can resolve within the package or against the receiving project’s existing history. For portable exports, include the entire referenced chain and issued document revisions if the receiver might lack them.

## Apply behavior

1. Read and validate the file against the selected project and verified location catalog. Reject unsupported versions, invalid IDs, broken references, invalid numerics, missing assets and hash mismatches. Validation is bounded to 24 MiB per file, 12 MiB per asset, 512 top-level records, 512 entries per visit, and 16 KiB per text field.
2. Preview record counts, dated visits, document revisions, scan locations and provenance. A canceled or invalid preview makes no writes.
3. A known package with identical content, or a different wrapper containing only known equal revisions, produces no new records. Reused IDs with different content, competing revisions, missing predecessors, and cycles block the whole import. Never resolve a conflict by replacing local issued content or a visit revision.
4. After explicit approval, recheck against the same local history snapshot. If history changed, require a new preview. Atomically append the approved package to the history. The mobile implementation stores the approved envelope for later re-export, so known assets can appear in more than one envelope without creating distinct revisions. Local history is bounded to 64 MiB per project. The project’s active draft, including unsaved edits, lives in a separate store. Local recording snapshots only a saved draft.
5. Export any recorded or approved package as a local JSON copy. The Lab uses a content-derived name in its Consultation Packages folder. v1 preserves original document and scan bytes. The receiver can re-encode the JSON wrapper. Media validation checks PDF and USDZ signatures and that original JSON is an object. Checksums do not validate geometry, archive contents, PDF safety, provenance claims or sender identity.

Desktop should implement a read-only preview from a saved offline package first. Keep the proposal and scan originals byte-exact, verify the approved desktop project and room catalog, and preserve previous visit revisions. Treat normalization and any explicit application of geometry to a design as a separate reviewed feature. No fixture ID mapping should ship in that adapter. Use the [fictional wire example](fixtures/consultation-exchange-v1.json) to compare JSON and asset digests across implementations.
