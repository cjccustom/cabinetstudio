# Current work package — 6.1b: Furniture components and hardware

Status: in progress, approved by the owner 2026-11-29.

- **Base:** 0e0151f, the end of 6.1a (release integrity). The independent review provisionally accepted 6.1a, with browser and full integration testing kept for the final integration gate.
- **Branch:** `sprint/furniture-components`.
- **Limits:** do not merge, deploy or publish; no new features; no changes to the selling-price standards. CS-603 and CS-604 are out of scope.

6.1a is closed for this package. The owner approved its strict drawing-approval policy: every newly published drawing set requires a new approval.

## Scope

1. **CS-601: furniture component grouping and dimensions.**
   - Components that differ in size or machining are never grouped together. There is one component per distinct physical geometry, material, grain and machining, and only identical parts are aggregated.
   - The same authoritative component definitions feed geometry, engineering drawings, cut lists, material takeoffs, estimating and purchasing.
   - Independently verify benchmark 09: the two smaller upper drawer fronts and the three full-width ones.
   - Test varied row heights and split drawers, doors and shelves, plus other furniture configurations (other case kinds, inset, beds, tables) for the same defect.
2. **CS-602: furniture hardware quantities.**
   - One shared placement and an exact part count for knobs and pulls, hinges and slides.
   - Independently test the 24-inch boundary and wide and narrow rows.
   - Independently verify the dresser's hardware quantities.

## Acceptance

- **Fixtures and tests:**
  - expected outcomes worked out independently of the code;
  - focused tests with exact counts;
  - targeted regression suites;
  - only the affected benchmark outputs regenerated.
- **Preserve:**
  - existing selling-price standards;
  - previously priced or signed terms (a job priced before the change keeps its estimate);
  - data compatibility, including saved hand edits.
- **Records:**
  - commits in logical groups;
  - the issue register, verification register and PROGRESS.md updated with evidence.
- **Delivery while GitHub is restricted:** a change report, a sanitized source archive, an incremental Git bundle, recovery patches and the updated fixtures. Stop when scope is complete.
