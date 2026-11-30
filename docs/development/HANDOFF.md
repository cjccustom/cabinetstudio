# Desktop handoff — 6.6b final closeout

- **Branch:** `sprint/component-materials`.
- **Base:** 06eb96c.
- **Code:** 6eed2e3.
- **Head:** the commit that adds this file.
- **Not merged, not deployed.**

## Done

### CS-634: solid-wood construction, chosen per piece (owner-approved)

| Method | What it builds |
|---|---|
| Hybrid | Visible solid wood. Plywood bottom, sub-top, back and dividers. Solid web frames, which their joinery needs. Dado-rabbet case. |
| Traditional | Solid case, bottom, sub-top, shiplapped 1/2" back and dividers. Dovetailed. |

- **One definition throughout:** the parts (geometry, render, cut lists), construction, classification, customer wording and calculation 2 all follow the choice.
- **The editor:** labels the methods and shows what each builds.
- **New solid pieces:** default to hybrid (proposed).
- **Older solid pieces:** keep their history. They're built and priced as before and flagged until a method is chosen; nothing is migrated.

### CS-631 and CS-633: corrected estimates, implemented as calculation version 2

| Calculation | What version 2 does |
|---|---|
| `caseMaterials` | Each manufactured component once, from the construction of the method chosen. |
| `tableMaterials` | Every engineering component, a metal base's wooden top included. |

- **Also in place:** sheet price-key aliases, backs and edge banding, and missing prices marked.
- **The default:** every job reads version 1. Issued and signed estimates and selling standards are unchanged.

## Decisions for you (impacts: `docs/development/evidence/6.6b/CS-631-analysis.md`)

1. **Approve calculation 2 as the default for new estimates?** For case pieces (CS-631) and tables (CS-633). Job selling price on the fictional fixtures:

   | Piece | Change |
   |---|---|
   | Paint-grade dresser | +$90 |
   | Stain-grade cherry dresser | +$190 |
   | Stain-grade white oak nightstand | +$160 |
   | Hybrid solid sideboard | +$620 |
   | Traditional solid sideboard | +$2,920 |
   | Square-leg table | +$30 |
   | H-stretcher table with a slatted shelf | +$980 |
   | Trestle table | +$1,180 |
   | Metal-base table | −$40 |
   | Bench | −$370 |

2. **Confirm hybrid as the default for new solid pieces.**
3. **Choose a method for existing solid pieces.** They're flagged until you do.

## Tests actually run

| Test | Result |
|---|---|
| `check:components` | 39 |
| Comparison with 06eb96c | identical except the flag |
| `check:construction` | 56 |
| `check:furniture` | 40 |
| `check:engineering` | 35 |
| `check:costs` | 42 |
| `check:pricing-version` | 41 |
| `check:phase6` | 54 |
| `test` | passed |
| `tsc` | clean |

## Limits

- **Beds:** remain open.
- **Deferred:** the library, parametric connections, drawings, lighting and photo, and 6.6c.
- **Benchmarks:** not regenerated.
- **CS-623 to CS-626:** due before integration.
