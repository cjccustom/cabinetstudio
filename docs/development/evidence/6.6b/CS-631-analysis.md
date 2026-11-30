# CS-631: case-piece materials, calculation 1 (today) against the construction schedule, and the proposed calculation 2

Fictional pieces; sheet prices set to fictional round numbers so both calculations price the same materials. Lumber at the A&M list. Nothing changed: every job stays on calculation 1 until the owner approves 2.

## Paint-grade dresser

- **Counted twice today:** Drawer front: 11.8 sq ft in the plywood area as well as in the lumber (the construction builds them solid).
- **Built but not priced today:** nothing.
- **Priced as one stock, built as another:** Plinth front: priced as plywood, built solid, Poplar (solid); Plinth return: priced as plywood, built solid, Poplar (solid); Plinth back rail: priced as plywood, built solid, Poplar (secondary); Plinth corner block: priced as plywood, built solid, Poplar (secondary).
- **Plywood and lumber, calculation 1 → 2:** $647 → $696 (+$50).
  - 1: Plywood (paint-grade birch plywood) $255; Poplar lumber $392
  - 2: Plywood (3/4" paint-grade birch plywood) $140; Plywood (1/4" birch plywood) $40; Poplar lumber $516
- **Selling price (the job's quote), calculation 1 → 2:** $25,140 → $25,230 (+$90).

## Stain-grade cherry dresser

- **Counted twice today:** Drawer front: 11.8 sq ft in the plywood area as well as in the lumber (the construction builds them solid).
- **Built but not priced today:** nothing.
- **Priced as one stock, built as another:** Plinth front: priced as plywood, built solid, Cherry (solid); Plinth return: priced as plywood, built solid, Cherry (solid); Plinth back rail: priced as plywood, built solid, Poplar (secondary); Plinth corner block: priced as plywood, built solid, Poplar (secondary).
- **Plywood and lumber, calculation 1 → 2:** $805 → $1,319 (+$514).
  - 1: Plywood (cherry plywood) $45; Cherry lumber $760
  - 2: Plywood (3/4" cherry veneer plywood) $280; Plywood (1/4" cherry veneer plywood) $70; Cherry lumber $934; Poplar lumber $35
- **Selling price (the job's quote), calculation 1 → 2:** $25,450 → $26,460 (+$1,010).

## Stain-grade white oak nightstand

- **Counted twice today:** Drawer front: 2.4 sq ft in the plywood area as well as in the lumber (the construction builds them solid).
- **Built but not priced today:** Leg corner block (solid, Poplar).
- **Priced as one stock, built as another:** nothing.
- **Plywood and lumber, calculation 1 → 2:** $338 → $568 (+$231).
  - 1: Plywood (white oak plywood) $45; White oak lumber $293
  - 2: Plywood (3/4" white oak veneer plywood) $150; Plywood (1/4" white oak veneer plywood) $75; White oak lumber $331; Poplar lumber $12
- **Selling price (the job's quote), calculation 1 → 2:** $21,680 → $22,130 (+$450).

## Solid walnut sideboard

- **Counted twice today:** nothing.
- **Built but not priced today:** Web frame front rail (solid, Walnut); Web frame back rail (solid, Poplar); Web frame side rail (solid, Poplar); Leg corner block (solid, Poplar).
- **Priced as one stock, built as another:** Sub-top: priced as plywood, built solid, Walnut (solid; Case bottom: priced as plywood, built solid, Walnut (solid; Divider between openings: priced as plywood, built solid, Walnut (solid).
- **Plywood and lumber, calculation 1 → 2:** $1,668 → $3,151 (+$1,483).
  - 1: Plywood (paint-grade birch plywood) $185; Walnut lumber $1,483
  - 2: Walnut lumber $3,104; Poplar lumber $47
- **Selling price (the job's quote), calculation 1 → 2:** $26,660 → $29,580 (+$2,920).

## A disagreement inside the model, for the owner

- The solid grade is described (on the case piece and in its parts list) as solid for what shows, with plywood for the back, bottom, sub-top and web frames; the construction schedule builds the bottom, sub-top and back solid (and the front web-frame rail in the species). Calculation 1 follows the description, calculation 2 the construction. Which is intended decides most of the solid sideboard’s difference.

## Proposal

- Calculation 2 (`quote.calc.caseMaterials = 2`) counts each manufactured component once, from the construction schedule: solid parts as lumber by species, sheet parts (backs and panels included) by sheet material and thickness, edge banding where an edge is banded.
- It would apply to new estimates only once you approve it as the default for new jobs (`firstRead`); issued and signed estimates keep calculation 1, as CS-611 keeps other calculations. Selling-price standards are unchanged; only the material quantities the price is calculated from change.
- Until then, nothing changes: every job reads calculation 1.

