# Current work package — CS-678 house floor plans (phases 1 and 2)

On `feature/house-plans` from 2f11c04. House model (walls at any angle, openings, rooms, fixtures, dimension sources) and permit floor plans (existing, demolition, proposed; PDF and DXF). See HOUSE-PLANS.md. The compact shop packet (P7–P10) is paused on `feature/compact-shop-packet`; the pilot production documents await independent verification.

# Current work package — CS-654 desktop workspace refinement (UI/UX), audit and proposal

On `sprint/ui-workspace` from 82f92c4 (the latest desktop checkpoint, containing all earlier desktop sprints). Deliverables for independent review and owner layout approval, before any restructuring: `ui-workspace/UI-AUDIT.md` (findings UX-01 to UX-42, measurements, review of `mobile/m3d10-app-sync` at f80ce47), `ui-workspace/PROPOSED-WORKSPACE.md` (information architecture, layouts, workflow step comparison, mobile integration, decisions D1–D5), `ui-workspace/IMPLEMENTATION-PLAN.md` (increments W0–W9), and the mockup `ui-workspace/mockups/workspace.html` with screenshots. No application code changed. QuickBooks packages CS-642 to CS-652 and the accountant-dependent items stay in BACKLOG.md.

# Backlog priorities (owner, 2026-12-01)

1. **CS-637:** root-cause the short case parts on Job P. Measurements first; no correction before the cause is confirmed.
2. **CS-638:** regenerate the Job P fireplace and soffit framing drawings from the corrected soffit height. The previous set is kept and marked superseded.
3. **CS-639:** review Job W's outputs after the software changes. The original design and issued pricing are preserved.
4. **CS-640:** Molding Profile Studio, a future work package.

Preserved: the consultation build (`sprint/consultation-ready` at 166fb0f) and the meeting materials. Real job names, files and dimensions stay private; the register uses neutral job letters.

# Current work package — CS-623 to CS-626 (job costing integrity)

On `sprint/job-costing` from 166fb0f (the consultation checkpoint, preserved): actual-cost completeness, frozen versus current baselines, structured cost categories, unset overhead. See HANDOFF.md.

# Current work package — 7A closeout (financial import safety)

On `sprint/bookkeeping-review` from e7dc2ab: the CS-636 import gate, stricter suggestions and split review, one company per review, private local storage, and safe CSV. See HANDOFF.md.

# Current work package — 7A (QuickBooks read-only bookkeeping foundation)

On `sprint/bookkeeping-review` from e46d798: CS-636, a read-only review of uncategorized posted purchases with suggested accounts, built on the existing financial connector. Drawings and furniture are unchanged. See ISSUE-REGISTER.md and HANDOFF.md.

# Current work package — 6.6c-A (cabinet shop drawings, first bounded package)

On `sprint/cabinet-shop-drawings` from 5acabe7: CS-635, a front elevation sheet in each cabinet's shop drawing. Furniture is deferred and unchanged. See ISSUE-REGISTER.md and HANDOFF.md.

# Current work package — 6.6b final closeout (selectable solid-wood construction and material reconciliation)

On `sprint/component-materials` from 06eb96c: CS-634 (construction method per piece), with CS-631 and CS-633 implemented as calculation version 2 and the defaults unchanged pending your approval. See ISSUE-REGISTER.md and HANDOFF.md.

# Current work package — 6.6b closeout (component materials and grain)

The closeout (3912f0d, on `sprint/component-materials` from c2bd6e1) corrects 6.6b per the review (CS-632), investigates CS-631 with a versioned correction proposed, and registers CS-633. See ISSUE-REGISTER.md and HANDOFF.md.

# Previously — 6.6a closeout and 6.6b: component materials and grain

Status: complete 2026-11-30, for independent review on GitHub.

- **Base:** 31966b9 (6.6a, provisionally accepted).
- **Branch:** `sprint/component-materials`.
- **Assignment:** `docs/coordination/NEXT-ASSIGNMENTS.md`, coordination branch 49a4ab6.
- **Deferred, as instructed:**
  - a general standalone component library, parametric connections, expanded drawing templates, and lighting and photo alignment;
  - CS-623 to CS-626 (still due before integration);
  - pagination and drawing scale;
  - real-GPU and physical print checks.

## 6.6a closeout (its own commit, f9846f7, be12ff6)

- **Saving a finished picture:** `keepRendered` stores it, then checks immediately before committing: the run still active and not cancelled, the same job, the alternative still present, the same design revision. The old picture keeps its file until the replacement is committed; a stored file that isn't used is removed.
- **Framing by projection:** a composed view is checked by projecting the subject's eight corners (each end, floor and top, at the wall and at its front) from where the camera stands, so corner and oblique views are tested like straight ones. The lens widens up to 70°, and "part is cut off" is said otherwise. Manual views are untouched.
- **What the projection showed:**
  - a level camera can't see the floor at a free-standing table's near edge, so furniture is now framed from as far back as the room allows, above the piece and looking down at its middle;
  - an island in view made a wall run's subject too deep, so cabinetry is checked at the run's own depth, up to 26".
- **Tests:** stop-after-current over two pictures, the save sequence (cancel, design change, commit failure, store failure), and projected corner framing.

## 6.6b (component materials and grain, 0938754)

- **The data:** `components` on a table or case piece holds a species and grain per component. The component id is stable: a table part's role, or a named case component (top, sides, bottom, back, face frame, dividers, drawer fronts, doors, shelves, legs, plinth). With nothing set, every output is exactly as before.
- **Through every output:**
  - **Parts:** they carry component, stock (solid or sheet), species and grain. A part with its grain across gives its length and width with the grain; its geometry is unchanged.
  - **Engineering and construction schedules:** they show species and grain.
  - **The 3D texture:** each part takes its own species and turns with its grain.
  - **Board feet and cost:**
    - a table's existing lumps are split by component, so total board feet are unchanged, and priced per species;
    - a case piece counts each part once, by its stock: plywood by sheet material, lumber by species;
    - a species with no price is marked missing, never shown as free.
  - **Solid wood:** a solid structural part with its grain across is short grain, and a cross-grain top moves along its length. Veneer plywood carries no such limit.
- **Fixtures:**
  - a walnut table on a hard maple base;
  - a bench with a cross-grain seat, and a cross-grain leg;
  - a cherry stain-grade dresser with walnut drawer fronts and cross-grain sides.

  Expected board feet and costs are worked from the documented allowances.
- **Not covered:** beds keep one species. Signed prices and calculation versions are unchanged.
