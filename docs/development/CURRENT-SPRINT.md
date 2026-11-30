# Current work package — 6.5: Usability

Status: complete 2026-11-30, for independent review on GitHub.

- **Base:** f814eb3, the end of 6.4, provisionally accepted and pushed to `sprint/customer-presentation`.
- **Branch:** `sprint/usability`.
- **Assignment:** owner-started; `docs/coordination/NEXT-ASSIGNMENTS.md` on the coordination branch.
- **Limits:**
  - **No financial corrections in this sprint.** They're registered and scheduled before final integration.
  - **Mobile:** none, and no clock-integrity work (that's Codex's).
  - **Calculations, prices and agreements:** unchanged.
  - **Integration:** no merge and no deploy.

## Scope

1. **Usability findings on the built app.** `check:usability` (new) runs the built app at desktop (1440×900) and iPad landscape and portrait (1180×820, 820×1180), on every workspace tab, with a fictional multi-room job. It measures:
   - the page scrolling sideways;
   - controls too small to hit (under 24 px, WCAG 2.5.8) or touch;
   - buttons with no name and fields with no label;
   - pictures with no text;
   - whether the save status is in sight;
   - whether every workspace tab can be reached.

   Confirmed findings are corrected (CS-627).
2. **Legacy presentation pictures (CS-628):** a model rendering with no design key is unverified. It's held back from customers until the owner reviews it and marks it current, or renders it again.
3. **Issue IDs reconciled:** CS-622 stays the render-provenance finding of 6.4. The cost findings get the next free IDs (CS-623 to CS-626) and are scheduled before final integration, not in this sprint.
4. **Retained for targeted refinement or integration (CS-629):** presentation pagination, drawing scale, and render camera framing.

## Acceptance

- `check:usability`: no findings across the 39 tab views. Before the fixes: 625 small controls, 5 unlabelled fields, and one control unreachable by keyboard.
- `check:presentation`, `check:browser-present` and `check:phase5` pass. The `tsc` and portal type checks are clean.
- Calculations aren't touched (CSS, labels and the presentation picture rule only), so the benchmark estimates aren't regenerated. 6.4's evidence stands.
