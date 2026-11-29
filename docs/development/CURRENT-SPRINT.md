# Current work package — 6.2: Engineering verification

Status: in progress, approved by the owner 2026-11-29.

- **Base:** 1ee3063, the end of 6.1c. CS-603, CS-604 and CS-611 are provisionally accepted, subject to final integration and physical manufacturing verification.
- **Branch:** `sprint/engineering-verification`.
- **Limits:**
  - do not merge or deploy;
  - no manufacturing cost reconciliation (6.3), additional features, machine-specific CNC development or unrelated integration work.

## Scope

1. **Review the cabinetry benchmarks** and independently verify:
   - panel dimensions and joinery allowances;
   - face frames, inset reveals and drawer dimensions;
   - hardware clearances and shared components;
   - material requirements and assembly resizing.
2. **Correct confirmed discrepancies only.** Don't redesign functioning engineering systems.
3. **Register the review findings:**
   - CS-612 furniture drawer-box deductions (in scope);
   - CS-613 zero-priced required items in internal costs (retained for 6.3);
   - CS-614 descriptive machining (retained for manufacturing readiness);
   - CS-615 five-piece drawer fronts without knob and pull machining (in scope).
4. **CS-612:** derive clearances from the selected hardware, the drawer-side thickness and verified manufacturer requirements. Don't assume all concealed slides share one deduction.
5. **CS-615:** investigate and correct.

## Acceptance

- **Dimensions:** keep finished component dimensions, rough stock dimensions and machining requirements distinct.
- **Configurable defaults:** construction defaults stay configurable where appropriate, not one hard-coded method.
- **Preserve:**
  - selling-price standards;
  - existing customer agreements;
  - calculation-version persistence.
- **Tests and outputs:**
  - targeted regression tests;
  - regenerate only affected benchmark outputs;
  - independently verifiable dimensional calculations.
- **Records:** the issue register, verification register and PROGRESS.md updated with evidence.
- **Delivery while GitHub is restricted:** a change report, a sanitized source archive, an incremental Git bundle, recovery patches and the updated fixtures. Stop when complete.
