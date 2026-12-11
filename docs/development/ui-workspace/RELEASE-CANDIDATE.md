# Desktop release candidate: CS-654 workspace redesign (W1–W8)

**Status: candidate for independent review. Not merged, not deployed.** Branch `sprint/ui-workspace`; the exact candidate SHA is the commit that adds this file (recorded in `PROGRESS.md`). Base of the sprint: `82f92c4`.

## What is in it

| Milestone | Owner status | What changed |
|---|---|---|
| W1 | provisionally accepted (fb620be) | Workspace shell: rail, project stages, header, File menu |
| W2–W3 | accepted (2e2f36c) | Design toolbar, Add palette, status bar; resizable and foldable panels, focus mode, kept preferences |
| W4 | provisionally accepted (e342199) | One docked inspector; the floating Editor retired with an automated field-parity check |
| W5 | provisionally accepted (91c41af) | Project outline, component library, context menu |
| W6 | for review | Shop › Orders, Drawings, Business, Furniture and Clients made consistent with the shell |
| W7 | for review | One key, tooltip and name per action; keyboard shortcut sheet (`?`); screen names; glyphs; no shop shortcuts while presenting |
| W8 | for review | Large-job speed (estimate, cut sheets, layout); reliable persistence testing (CS-655, CS-658); "Changed in another window"; outline identity by ID |

Unchanged by design: pricing policy and every figure (estimate, costs, cut lists, drawings, release checks, benchmarks), the project file format, the portal, QuickBooks and Shop Clock behaviour, and the customer presentation's content and privacy.

## Regression gate

All suites pass: about 25 Node suites, five `verify-*.py` scripts and 18 browser suites, including shell 131/0 (three runs), layout 73/0, inspector 197/0 and render 37/37. The exact commands and counts are in `VERIFICATION.md`, under "CS-654 consolidated regression gate".

## Known limitations

- Timings are from a headless Linux container, not from the owner's MacBook or iPad; trackpad, GPU and touch are unverified.
- On a 300-cabinet job, opening the Estimate takes about 3.5 s and an edit paints in about 90 ms. Typical jobs (the sample kitchen) are within budget.
- All browser checks that write storage and reload now use the W8 helpers; the gate's one failure (`check:render`, a harness race) was fixed in the check and passed on rerun.
- The "Changed in another window" warning stays until reload; the later save still wins, as before, but is no longer silent.
- Safari and iPad storage behaviour are not covered by the persistence suite (Chromium only).
- W9 (mobile exchange, reference scans, verified measurements, scan-to-design) is planned only: `W9-JOINT-PLAN.md`.

## To accept

1. Independent review of W6–W8 and this gate.
2. Owner try-out on the MacBook (and iPad for Present).
3. Merge and deploy only with the owner's explicit approval.
