# Desktop handoff — 6.6b closeout

- **Branch:** `sprint/component-materials`.
- **Base:** c2bd6e1.
- **Code:** 3912f0d.
- **Head:** the commit that adds this file.
- **Not merged, not deployed.**

## Corrected (CS-632)

- **Grain never changes physical sizes.** Drawer boxes and their pricing, hardware and joinery are unaffected. `cutSize` gives sizes with the grain for cut lists and engineering. A grain choice alone changes no quantity or price.
- **Species estimates come from the canonical components:**
  - **Tables:** from the engineering components, with stretchers, shelves, slats, feet and columns included.
  - **Case pieces:** from the construction schedule, each component once. Sheet materials are by thickness (1/4" backs and panels), lumber by species (secondary poplar), edge banding where banded, and missing prices are marked.
- **Customer scope:** names the components in another species.

## Investigated (CS-631): a decision for you

The evidence is `docs/development/evidence/6.6b/CS-631-analysis.md`. Today's case estimate:
- **double counts** paint- and stain-grade drawer fronts;
- **omits** web frames and corner blocks;
- **prices some solid parts as plywood:** plinths, and a solid piece's bottom, sub-top and dividers.

That last point comes from a disagreement inside the model: the solid grade is described as plywood for the back, bottom and web frames, while the construction builds them solid.

**Proposed:** calculation version 2, construction-based, for new estimates. Version 1 stays the default and keeps issued and signed estimates as they are.

**Impact on the fictional fixtures:**

| Piece | Materials | Job selling price |
|---|---|---|
| Paint-grade dresser | +$50 | +$90 |
| Stain-grade cherry dresser | +$514 | +$1,010 |
| Stain-grade white oak nightstand | +$231 | +$450 |
| Solid walnut sideboard | +$1,483 | +$2,920 |

## Registered

**CS-633:** today's table lumber omits stretchers, shelves, slats and feet. A versioned correction is proposed, for your approval.

## Tests actually run

| Test | Result |
|---|---|
| `check:components` | 26 |
| Outputs without choices against 31966b9 | byte-identical |
| `check:furniture` | 40 |
| `check:construction` | 56 |
| `check:engineering` | 35 |
| `check:costs` | 42 |
| `check:pricing-version` | 41 |
| `check:phase6` | 54 |
| `test` | passed |
| `tsc` | clean |

## Limits

- **Beds:** remain open.
- **Deferred:** the general library, parametric connections, drawings, and lighting and photo perspective.
- **CS-623 to CS-626:** still due before integration.
