# Desktop handoff — 6.6a closeout and 6.6b (component materials and grain)

- **Branch:** `sprint/component-materials`.
- **Base:** 31966b9 (6.6a).
- **Head:** the commit that adds this file.
- **Not merged, not deployed.**

## 6.6a closeout (f9846f7, be12ff6, separate commit)

- **`keepRendered`:** store, then guard (run, cancel, job, alternative, design revision) immediately before commit. The old file is kept until the new picture is committed; an unused new file is removed.
- **Framing:** checked by projecting all eight subject corners, so oblique and corner views are verified, not assumed. The lens widens or the crop is said; manual views are untouched. Furniture is framed from farther back, looking down; wall runs are checked at their own depth.
- **Tests:** stop-after-current over two pictures, six save-sequence cases, projected corner fits.

## 6.6b (0938754)

- **Data:** per-component species and grain on tables, benches and case pieces, keyed by stable component ids. Nothing set means identical output.
- **Carried through:** parts and cut-list dimensions with the grain; engineering and construction schedules; 3D texture species and rotation; board feet and cost by species; short-grain and movement checks; solid versus sheet/veneer.
- **Editor:** "Materials by part" in the table and case editors.
- **Registered:** CS-631, double-counted fronts in the default case estimate, for your decision.

## Tests actually run

| Test | Result |
|---|---|
| `check:render` | 37 |
| `check:components` | 23 |
| `check:furniture` | 40 |
| `check:construction` | 56 |
| `check:engineering` | 35 |
| `check:costs` | 42 |
| `check:pricing-version` | 41 |
| `check:phase6` | 54 |
| `test` | passed |
| `tsc` | clean |

## Limits

- **Beds:** one species.
- **Tables with choices:** priced by $/BF (own, then A&M, then the job's), not A&M lineal-foot lines.
- **Benchmarks:** not regenerated; the no-choice identity is tested instead.
- **Rendering:** software WebGL only.
