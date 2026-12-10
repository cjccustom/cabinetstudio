# Scan-to-design architecture for desktop

Coordination reference is Claude’s W2 checkpoint `f35b4f97fecd7cdf88f0ccf79471f745ef0a0303` on `sprint/ui-workspace`. W9 keeps the flagged manual CSX port and read-only reference scan overlay. The later scan-to-design phase adds a separately approved room proposal. The [W9 contract](W9-SCAN-TO-DESIGN-REQUIREMENTS.md) defines exchange identity and archive behavior.

## Inputs and derived geometry

1. Accept an approved, checksum-verified CSX scan revision for the exact project authority, project, property, floor and room. Retain original RoomPlan JSON and USDZ under immutable revision IDs and hashes. Use JSON as the source for geometry. Keep USDZ for viewing and comparison.
2. Decode to a normalized scan with explicit units, typed surfaces, native IDs, parent IDs, 4×4 column-major transforms and coordinate-space provenance. Apply each surface’s local-to-capture transform before flattening to the capture X/Z plane. Preserve vertical coordinates where needed for heights, sills and ceilings. Convert meters to inches once at the desktop adapter with the exact factor `1 / 0.0254`. Store the source digest, parser version, frame and chosen capture-to-design transform alongside the derived geometry.
3. Build candidate wall segments from transformed geometry. Associate a door, window or opening with its recorded wall ID and project its position onto that segment. Preserve missing or ambiguous associations as review items. Keep curved surfaces, gaps, angled corners, obstructions and overlapping detections visible. Use verified shared-coordinate metadata and a common floor ID to compare adjoining captures. Independent origins and separate floors each require explicit alignment.
4. Keep a read-only reference that can show original versus derived geometry. Generate a proposed room edit against an exact desktop design revision. Show added and changed walls, openings and dimensions, the scan revision, and missing or conflicting fields. The first increment targets rectangular rooms with four identifiable walls and representable openings. Other shapes stay available as references until the desktop room model supports faithful editing.

## Desktop boundary and approval

The W2 base has a four-wall `WallId` model. Its existing legacy `src/model/roomScan.ts` routes scans through an approximate rectangular draft and fills some missing dimensions. Keep that behavior in the legacy path. The new RoomPlan adapter should re-use the existing room edit action only after validating a representable proposal. Use the W9 exchange port for source access, a pure conversion module for proposals, and the owner-facing workspace action for one undoable apply operation. Preserve existing cabinet placements. A conflicting design revision or a changed scan or alignment invalidates the preview and requires review again. Replaying the same approved proposal should add nothing.

Each proposed dimension retains its source scan and native surface ID, extracted value, transform, unit and method. Captured values start as estimated. Field verification adds a separate observation with observer, method, physical value and time. Present conflicts side by side and require an explicit choice of the verified measurement before any manufacturing approval. Verified alignment and verified file bytes are independent of verified dimensions. Keep prior observation and scan history available after any edit.

## Hardware-independent acceptance

- Start with synthetic RoomPlan-shaped fixtures for a rotated rectangular room, a two-room verified shared floor, independent origins and multiple floors.
- Exercise finite transforms, deterministic inch conversion, missing parent IDs, reversed wall directions, overlapping openings, sloped ceilings and nonrectangular geometry. Verify unsupported cases stay reviewable without creating invented walls or dimensions.
- Verify exact-source review, one undoable apply, stale-preview rejection, preserved cabinet positions, duplicate resistance, immutable original asset hashes and original estimates retained alongside verified measurements.
- Check one unchanged W9 archive import before and after the new feature flag is enabled. Simulated dimensional checks validate conversion. Physical survey accuracy requires a separate measured comparison.
