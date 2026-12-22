# Solid stock requirements and cutting plan (CS-663): Claude implementation, for Codex verification

Branch `feature/solid-stock`, based on `release/desktop-stage-a`. The RC3 candidate is unchanged: this branch adds new modules and a check, and changes no existing calculation, price or output. Nothing is merged or deployed.

Customer jobs are referred to here only as the **pilot job** (its cut list was issued by production build `1f2f6b1`) and the **next job** (cabinets, a table and a bench). Their designs, reports and figures are private: they are kept outside the repository and are not committed.

## The problem

On the pilot job, the face frame stock list recommended far more hardwood than was needed. `faceframe.ts` has not changed since `1f2f6b1`, so the current code reproduces the list as issued. Below, each cause is measured separately, applied one at a time in this order. Figures are lineal feet on the pilot job's issued list, all species included.

| Step | Lineal ft | Change | Cause |
|---|---|---|---|
| As recommended | 834 | | Board counts by length |
| Rounded once, not per length group | 803 | −31 | `byLength` rounds each length group up separately, after the +15% |
| No 15% on top of the plan | 698 | −105 | 15% is added to a plan already padded by every allowance below |
| No framing in the hardwood list | 564 | −134 | 2x nailers, blocking and ledgers (species "2x framing") are planned as 1x6 hardwood |
| 1" end trim instead of 2" | 524 | −40 | 2" off each end of every surfaced board |
| 1/16" joint + kerf, no edge cleanup on S4S | 484 | −40 | 3/16" rip allowance plus 1/4" edge cleanup leaves 5 1/4" of a 1x6: two 1 1/2" strips, not three |
| New plan, same parts | 334 | −150 | Packing: see below |

**Packing.** Each width was packed into its own strips, and strips shared a board only when the board lengths were equal. Every board was a 1x6.

**Infeasible items.** These went on the list without a warning:
- 49 pieces wider than the board, each given a "1x6" of its own: 6" baseboards, 9 1/2" rails and a 16 1/2" mantel shelf.
- 1 1/2"-thick parts (capital blocks and the mantel shelf), counted as 4/4.

**Cost mismatch.** Costs were worked from 15% over the plan's lineal feet, not from the boards in the list. On the next job, a 3/4 x 5-1/2 was priced while the boards were sized at 6" wide.

**Not quantified:** what the pilot job actually bought and has left over. Those figures come from the owner.

## What was built

### `src/model/solidStock.ts`

**`solidSources(p)`: one list of the solid-wood parts.** It covers:
- cabinet face-frame parts and solid tops and caps;
- coffer ceiling parts and flat room casing;
- furniture from the engineering's components: tables and benches (`engineer`), case pieces and beds (`engineerCase`, `engineerBed`, solid components only).

Construction lumber is listed apart. Each `SolidRequirement` carries:
- a stable id (`assembly/name#n`), its origin and the assembly it belongs to;
- species and grade;
- finished and rough L/W/T;
- grain, and every allowance by name;
- appearance and grain match;
- how it is made: ripped, glued up (strips and their width) or laminated (layers and their thickness);
- whether it may come from offcuts.

**How a part is made.**
- **Thickness.** The thinnest stock that is at least the part's thickness. Glued and laminated blanks also lose 1/8" when flattened.
- **Lamination.** A part thicker than any stock is laminated, with the fewest layers and then the least waste.
- **Glue-ups.** A part wider than the widest board is glued up from strips no wider than `maxGlueBoard`. Each strip has both edges jointed, and the panel is ripped and trimmed after glue-up.

**`optimizeGroup`: the cutting plan, by species and thickness.**
1. Each board is ripped into strips, and each strip is crosscut. Several widths can share a strip, with a second rip for a narrower part when the sliver is narrower than the part.
2. For every board, the optimizer tries every size the yard sells at every evaluated length (8', 10' and 12', plus 14' and 16' only when a part needs them).
3. It picks the lowest cost per area placed. Offcuts already in the plan come first, then shop inventory.
4. A part that no board can yield is listed in `unmakeable` and as a warning. It is never given a board silently.

**Outputs.**
- **A.** Finished components.
- **B.** Rough requirements.
- **C.** Optimized stock: the boards.
- **D.** Purchase: C plus spares for defects. Spares are `defect`% of each species and thickness's lineal feet, rounded to the nearest whole board once, at the shortest standard length.
- **E.** Estimating allowance: C plus `estimating`%, labeled "not a quantity to buy".

Board counts, lineal feet, nominal board feet and cost in C and D all come from the same board list.

**`verifyPlan(plan)`: physical checks.** It checks that:
- every blank is placed exactly once, or is listed as unmakeable;
- every blank is on its board, outside the end trims, on a board of its thickness and within its strip;
- any two blanks are at least a kerf apart;
- C's count and lineal feet equal the boards in the plan.

### `src/model/solidStockReport.ts`

- `solidStockHtml`: a printable plan.
  - The purchase (D) comes first, for the yard.
  - Then the A–E summary with every allowance stated, and the comparison with the old calculation.
  - Then A and B, part by part.
  - Then the boards, one by one: an SVG diagram with parts, ids, strip widths, end trims, offcuts and waste, a grain arrow, and the cutting sequence (trim, rip each strip, crosscut it, keep the offcuts).
- `requirementsCsv`: A and B as a CSV file.
- `originalMethod` and `waterfall`: the comparison table above.

## Defaults (all are settings)

| Setting | Default | Why |
|---|---|---|
| Lengths evaluated | 8', 10', 12' (14', 16' for long parts) | Common S4S lengths |
| Kerf | 1/8" | |
| Joint a sawn edge | 1/16" | S4S has a straight factory edge, so there is no edge cleanup |
| End trim | 1" a board end | Old value 2" |
| Crosscut allowance | 1/2" a part; 1" for furniture | Tenons are already in the furniture's finished lengths |
| Glued panels | +1/2" wide, +1" long, 1/16" jointed off each glue edge, 1/8" flattened | |
| Glue-up board | no wider than 5 1/2" | |
| Offcut kept | from 12" × 1 1/4" | |
| Defect spares (D) | 10% | **Owner decision** |
| Estimating (E) | 15% | Matches the old waste figure; for pricing only |

## Not changed (needs approval or a new gate)

- **Pricing.** `quote.ts`, `faceFrameNeeds` and the furniture estimates are untouched. No selling price or calculation version changes.
- **Shop outputs.** Procurement, the Face frames panel and the drawing packet still print the old list. Wiring the new plan into them changes shop output and needs a regression gate. That is the proposed next step after verification.
- **Coffer ceiling stock.** The quote prices it as prepped stock from a millwork supplier, but the old purchasing list also plans it as boards. The new plan keeps it as manufactured parts. If the stock is bought prepped, it should leave the plan **(owner decision)**.

## Calculation versions on the next job

The job has no `quote.calc` written, so it reads:

| Calculation | Version | What it does |
|---|---|---|
| `furniture` | 1 | Its price had gone out |
| `tableMaterials` (CS-633) | 1 | Table lumber is A&M surfaced boards by the lineal foot, part by part (`tableStock`); stretchers are included |
| `caseMaterials` (CS-631) | 1 | |

The version-2 component calculation is not active. Both versions omit nothing structural on this job's table and bench, but they differ from the engineering on thickness:
- **Table top.** `tableStock` prices it from 1-1/4 S4S, flattened to about 1-1/8, while the drawings call for a 1-1/4" finished top. The new plan makes the drawn thickness from 1-5/8 stock. **Owner decision:** 1-1/8" top as priced, or 1-1/4" as drawn. The agreed price is not changed either way.
- **Legs.** 3" and 2" legs are laminated (two layers), as `tableStock` assumed. The glue line shows on two faces. **Owner decision:** accept the glue line, or buy 12/4 and 8/4 rough.

The bench's engineering check is still open: "apron tenons meet inside a 2" leg: mitre their ends (or shorten them to 5/8")".

## Tests

`npm run check:solid-stock`: 50 passed, 0 failed (fictional parts and the sample project). It covers:
- narrow face-frame strips (three 1 1/2" from a 1x6), short rails sharing strips with mixed widths, long stiles on a long enough board;
- a part too long, reported and not placed;
- wide glue-ups, and a 6" part taken from a wider board, never a 1x6;
- laminated legs;
- offcuts and shop inventory;
- material conservation, and C/D/E consistency (D = C + spares, rounded once);
- choosing between mixed board widths, and random-width rough stock with a missing price;
- a full fictional table and bench, with stretchers, laminated legs and glued tops;
- unique ids, no framing in the hardwood plan, every blank placed once;
- the printable plan, CSV and SVG.

Also run: `npx tsc --noEmit -p .` (clean) and `npm test`.

## For Codex: what to verify independently

1. Use the fictional sample project and the check's fixtures. Recompute rough sizes, glue-up strip widths and lamination layers by hand for a sample of parts.
2. Physical feasibility of a few printed boards: strip widths plus kerfs fit the board width, and the crosscut lengths plus kerfs and end trims fit the board length.
3. Purchasing consistency: D's boards, lineal feet, board feet and cost all describe the same boards; E is never presented as a purchase.
4. Whether the defaults (end trim, joint, flattening, glue board, defect spares) are reasonable for this shop's S4S supplier.
5. Privately, on the owner's copies of the two jobs (not in the repository): the next job's package, and the pilot job's comparison against what was actually bought.

The next job's package is not released for manufacturing until this verification passes.
