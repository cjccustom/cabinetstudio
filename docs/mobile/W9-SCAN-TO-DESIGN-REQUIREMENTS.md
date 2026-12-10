# W9 workspace integration and scan-to-design requirements

Desktop coordination reference: `sprint/ui-workspace` at the W3 checkpoint `902a7b75294d0cc25e1ab9e2b30092806dde7965`. Mobile review baseline: `365f82d1aa7d9aba5b611d0a183dfa612316e901`. The requirements below are for Claude’s W9 implementation and the next design phase.

## W9 manual exchange

- Put a small platform-neutral port under the planned `src/exchange/` boundary. Expose issue, inspect, preview, approve, reject and reference-scan access to the workspace. Keep the manual CSX adapter available offline and behind the W9 flag. Treat the existing standalone Node adapter and Exchange Desk as reference implementations for exact issued-base review and archive behavior.
- Resolve the desktop project and its property, floor and room by stable IDs. Bind each package to the authoritative project ID and the exact issued revision ID and fingerprint. Preserve historical IDs through renames and relocation. Show mismatches and duplicates in the review drawer, and require the owner to resolve an unknown identity before import.
- Present issued documents as read-only. Preview the returned visit, scan provenance and attachments before approval. Bind approval to the reviewed candidate bytes, issued base and archive generation. Keep returns in an additive consultation archive with stable visit and revision IDs. Replaying the same return must yield the same disposition without creating another visit. Competing approvals must produce one consistent archive result.
- In the issue flow, **Also send to the iPad** reuses the existing issued artifact. It must never reissue a proposal from the editable desktop design. Preserve manual file export alongside any later sync adapter.
- Keep production project edits, pricing, issued bytes and manufacturing output outside the exchange adapter. Verify this with synthetic before/after digests. Review, approve, reject and replay are W9 acceptance checks. Authentication, transport status and notifications may remain behind a later adapter.

## Reference scan overlay

- Retain original RoomPlan JSON and USDZ byte-for-byte with SHA-256, package and scan revision IDs. Parse geometry into a read-only overlay. A derived preview is replaceable and carries the source revision, digest, parser version and transform used to produce it.
- Keep the native capture unit and axes explicit. RoomPlan surface transforms are meters in a documented capture coordinate space. Apply unit conversion and the capture-to-design transform exactly once at the overlay boundary, and preserve the transform with the derived preview.
- Show rooms together only when their source demonstrates verified shared coordinates. A common floor ID or matching room names alone do not establish alignment. Treat independent origins and floor-to-floor placement separately. Preserve incomplete surfaces and unresolved opening parents for review.
- Surface capture freshness, the displayed source revision, estimated dimensions and unresolved alignment. Imported or rendered geometry must remain reference-only until the later design proposal step.

## Subsequent scan-to-design phase

Design a separate proposal step that maps selected walls, openings and verified measurements into an editable draft. The owner should see the exact scan revision, alignment and changes before applying them. Use deterministic object mapping, protect existing coordinates and user geometry, and make the operation undoable and idempotent. A newer scan revision must prompt for comparison. It must not replace a survey, generated design, or prior reference automatically.

First cover the workflow with synthetic fixtures for independent captures, a shared-space multi-room capture, multiple floors, missing opening parents, and conflicting verified measurements. Keep generated proposals separate from approved design and manufacturing releases. Carry measurement provenance and distinguish scan estimates from independently verified inputs. The physical commissioning run verifies capture and exchange behavior. It does not independently establish dimensional accuracy.

The [scan-to-design architecture](SCAN-TO-DESIGN-ARCHITECTURE.md) details the normalization, conversion, proposal and field-verification boundaries against the current desktop room model.

The standalone scan-to-design module can consume a verified W9 archive selection through its read-only entry point. The W9 adapter should retain stable location and selected scan revision IDs, pass the exact issued and returned CSX, and keep design application outside the exchange panel.

The [field review handoff](SCAN-TO-DESIGN-FIELD-REVIEW.md) defines optional CSX observation metadata and the desktop comparison and compare-and-swap boundaries. W9 retains the manual archive path and existing workspace layout.
