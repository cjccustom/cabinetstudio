# Desktop handoff — 6.6c-A (cabinet shop drawings, first increment)

- **Branch:** `sprint/cabinet-shop-drawings`.
- **Base:** 5acabe7.
- **Code:** d5f102e.
- **Head:** the commit that adds this file.
- **Not merged, not deployed.** Furniture is unchanged; pricing and estimate versions are untouched.

## Done (CS-635)

Each cabinet's shop drawing now has a **front elevation sheet**, right after the existing drawing sheet (face frame, section, side panel):

- **Fronts:** each door and drawer front drawn solid, with its W × H. Sizes come from the parts' outline, the same authority as the cut list.
- **Dimensions:** front edges chained across the top and up the right; the overall size is the cabinet's own.
- **Hinges:** hinge centers are dimensioned up the hinge edge, using the same rule as the hardware list.
- **How the fronts sit:**
  - inset: at least the reveal, with pairs cut to a whole 1/16";
  - overlay or frameless: the gap between fronts;
  - both: the measured distances from the cabinet edges.
- **Unknowns are named, not guessed:** the hinge cup setback, pulls and knobs, lift-up hardware, and appliance openings.
- **Identification:** cabinet ID, revision (Original or Rev n), "All dimensions in inches", scale with "print at 100%", the scale bar, and a schedule of the fronts.

## Evidence (fictional fixtures, fictional title block)

`docs/development/evidence/6.6c-A/`:
- `sample-shop-drawings.pdf`: the inset face-frame and frameless overlay cabinets, drawing sheet and front elevation each;
- the same four pages as PNGs.

## Tests actually run

| Test | Result |
|---|---|
| `check:shop-drawing` | 33 (sizes derived independently; QA on tabloid and letter) |
| `npm test` | passed (sheet count updated to 4 per cabinet group) |
| `check:drawings` | 43 |
| `tsc` | clean |

## Limits and open items

- **Not drawn:**
  - a plan detail of the inset/overlay edge;
  - pull locations, which aren't dimensioned.
- **Chains:** chain segments under 0.1" are dropped by the existing chain helper (for example, a frameless 1/16" edge); the notes state them.
- **Other pieces:** pilasters, shelves and mantels keep their single sheet.
- **Not run:** the broad regression and a physical print.
- **Next (per coordination):** QuickBooks read-only integration, then the cabinetry workflow and CS-623 to CS-626. No next package was started.
