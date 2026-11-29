# Current work package — 6.1c: Furniture construction, and pricing-calculation versions

Status: in progress, approved by the owner 2026-11-29.

- **Base:** 41a9eb1, the end of 6.1b. CS-601 and CS-602 are provisionally accepted, with final integration testing outstanding.
- **Branch:** `sprint/furniture-construction`.
- **Limits:**
  - do not merge, deploy or publish;
  - no unrelated functionality;
  - no changes to the selling-price standards;
  - internal manufacturing cost corrections are kept separate from contractual selling prices.

## Scope

1. **CS-603: missing bed support components.** Bed construction generates complete, individually identifiable manufacturing components: slat ledgers, center supports and their legs, and the other supports.
2. **CS-604: furniture joinery definitions and manufacturing geometry disagree.**
   - The selected construction and joinery drive:
     - component geometry and machining;
     - material takeoffs and hardware;
     - engineering drawings and internal manufacturing cost.
   - In scope:
     - web frames;
     - drawer construction;
     - frame-and-panel components;
     - shiplapped backs;
     - plinth assemblies;
     - joinery-dependent dimensions.
   - Components are not grouped by dimensions alone when machining, material, grain or joinery differ.
   - Mirrored components are distinguished.
   - Approximate construction geometry is never presented as manufacturing-ready.
3. **CS-611** (raised by the owner as "CS-610", which the register already uses for the sample-presentation finding): the calculation version used to price a project is persisted and stays consistent throughout its lifecycle.
   - The earlier mechanism could revert newly priced projects to legacy calculations on signing or production.
   - The `furnitureComponents2` override had no control.
   - Test before publishing, after publishing, after signing, in production and through change orders.
   - Preserve signed agreements and previously issued pricing.

## Acceptance

- **Expected values:** worked out independently; the affected furniture benchmarks independently verified.
- **Tests:** targeted regression tests; only affected outputs regenerated.
- **Preserve:**
  - selling prices (no change from 41a9eb1 for new or priced jobs);
  - signed agreements;
  - data compatibility.
- **Records:**
  - commits in logical groups;
  - the issue register, verification register and PROGRESS.md updated with evidence.
- **Delivery while GitHub is restricted:** a change report, a sanitized source archive, an incremental Git bundle, recovery patches and the updated fixtures. Stop when scope is complete.
