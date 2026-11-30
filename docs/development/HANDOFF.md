# Desktop handoff — work package 6.6a (render cancellation and camera framing)

- **Branch:** `sprint/render-quality`.
- **Base:** 1d33f19 (6.5).
- **Head:** the commit that adds this file.
- **Not merged, not deployed.**

## Done

- **CS-630, stopping a render:**
  - **Before:**
    - "Stop after this one" also cut the current picture short and saved it over the good one;
    - a stop took up to 4 passes to be seen;
    - nothing stopped a late or stale result.
  - **Now:**
    - "Stop after this one" finishes and keeps the current picture, then stops;
    - "Cancel now" stops the current picture and discards it (earlier picture kept);
    - runs are numbered, so late results are ignored;
    - a design change mid-render means the picture isn't kept;
    - the renderer yields every pass;
    - the WebGL context is released.
- **CS-629, framing part:**
  - composed views fit top to bottom as well as across (a straight-on view at mid-height);
  - furniture is framed;
  - "part is cut off" is said when even 70° can't fit;
  - kept views are untouched.

## Tests actually run

| Test | Result |
|---|---|
| `check:render` | 25 |
| `tsc` | clean |

Nothing else was run, as instructed.

## Evidence

- `scripts/check-render.ts`;
- `docs/development/evidence/6.6a/` (3 composed-view screenshots, fictional);
- VERIFICATION.md and ISSUE-REGISTER.md (CS-629, CS-630).

## Limits

- Software WebGL only.
- The walk-in pantry sample can't be framed whole, and says so.
- Pagination and drawing scale (CS-629) remain open, as does the rest of 6.6.
