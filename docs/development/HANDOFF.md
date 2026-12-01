# Desktop handoff — CS-638, CS-637B, CS-639, job-costing closeout

- **Branch:** `sprint/job-costing`.
- **Base:** 196e4e2.
- **Not merged, not deployed.** Issued prices, customer designs (read only, privately) and the consultation materials are untouched. Real jobs appear only as neutral letters.

| Item | Result |
|---|---|
| CS-638, soffit and framing | **The rule is in the model:** the soffit frame hangs 1/4" below the picture moulding; its front edge is in line with the moulding's back; layer 2 is full 2x4s. Tests cover it. **Rev 2** framing drawings delivered privately, with rev 1 stamped SUPERSEDED. The opening and power were checked against the insert's spec. Clearances to combustibles need the installation manual. |
| CS-637B, case top | Cut list, 3D, side layout, section and order of work agree. Fixed: the top joint is read from geometry, and a differing right side is described. |
| CS-637A, front gap | Open: the sides' as-cut depth still to be measured. |
| CS-639, Job W | Audit complete. Prices, cut sizes, customer and install sets, and furniture unchanged. The shop set gains a front elevation sheet per cabinet group. The five wall cabinets' tops move to flush rabbets with a 13/16" rail lap; visually reviewed. |
| Job-costing closeout | Category selectors; legacy $0 overhead confirmation; issued-proposal estimates as the baseline until signing; each missing-cost warning acknowledged before the actual profit is final. |

## Tests

| Test | Result |
|---|---|
| `npm test` | passed |
| `check:drawings` | 43 |
| `check:construction` | 56 |
| `check:shop-drawing` | 33 |
| `check:job-costing` | 30 |
| `check:costs` | 43 |
| `check:phase4` | 93 |
| `check:business` | 97 |
| `check:pricing-version` | 41 |
| `tsc` | clean |
| `build:preview` and `check:browser-expenses` | 9 |

**Not run:** the broad regression, and a visual pass of the new costs controls.
