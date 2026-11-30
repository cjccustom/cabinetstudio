# Current work package — 6.6a: Render cancellation and camera framing

Status: complete 2026-11-30, for independent review on GitHub.

- **Base:** 1d33f19 (6.5, provisionally accepted).
- **Branch:** `sprint/render-quality`.
- **Assignment:** `docs/coordination/NEXT-ASSIGNMENTS.md`, coordination branch ff62ed1.
- **Scope:** only active render cancellation and automatic camera framing (CS-629's framing part).
- **Out of scope, retained:**
  - the rest of CS-629 (pagination, drawing scale);
  - the remaining 6.6 backlog;
  - CS-623 to CS-626.
- **Not done:** no presentation packages regenerated and no unrelated suites run, as instructed.

## Acceptance

- **Cancelling:**
  - work in progress stops within one render pass;
  - an unfinished or late result is discarded, and the WebGL context is released;
  - the dialog comes back, and earlier good pictures are kept;
  - a picture whose design changed while it rendered isn't kept.
- **Restarting after a cancel:** it renders and replaces correctly, with nothing late from the cancelled run.
- **Composed views:**
  - they fit their subject across and top to bottom: base and wall cabinets, tall runs, wall cabinets alone, furniture;
  - they frame the room on screen in a multi-room job;
  - where even the widest lens can't fit it, they say part is cut off;
  - kept (manual) views are never moved.
- **Evidence:** `check:render`, plus a few synthetic screenshots.
