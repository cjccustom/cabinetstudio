# Desktop handoff — work package 6.5 (usability)

- **Branch:** `sprint/usability`.
- **Base:** f814eb3 (6.4, also on GitHub as `sprint/customer-presentation`).
- **Head:** the commit that adds this file; see `git log`.
- **Not merged, not deployed.**

## Done

- **CS-627 (usability):** controls are at least 24 px, and 40 px on touch screens. Five fields that had no label now have one, and a room can be removed with the keyboard. `check:usability` (new) runs the built app on all 13 tabs at desktop and iPad landscape and portrait. It found 625 small controls and 5 unlabelled fields before, and 0 findings now. The scan also confirms no sideways scrolling, the save status in sight, and every tab reachable.
- **CS-628 (pictures):** a model rendering with no design key is unverified. It's held back from customers until the owner marks it current, which stamps its design's key, or renders it again.
- **Registered:**
  - **CS-623 to CS-626:** actual-cost completeness, frozen against current estimate baselines, structured cost categories, unconfigured overhead. They're the next free IDs (CS-622 stays render provenance) and are scheduled before final integration.
  - **CS-629, retained:** pagination, drawing scale, camera framing.

## Tests actually run

| Test | Result |
|---|---|
| `check:usability` | 0 findings in 39 views |
| `check:presentation` | 62 |
| `check:browser-present` | 25 |
| `check:phase5` | 76 |
| `check:phase6` | 54 |
| `test` | passed |
| `tsc` | clean |

- **Not rerun:** other suites (unchanged code), the Python verifiers and benchmarks (no calculation changed).

## Evidence

- `docs/development/VERIFICATION.md` (6.5 entry);
- `docs/development/ISSUE-REGISTER.md` (CS-623 to CS-629);
- `docs/development/evidence/6.5/` (iPad portrait screenshots, fictional data);
- `scripts/check-usability.ts`.

## Limits

- No physical iPad, screen reader or print test.
- Touch sizes rely on `pointer: coarse`, confirmed in emulation only.
- No financial corrections and no mobile or clock work, per the assignment.
