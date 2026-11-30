# Current work package — 6.4: Customer-facing quality

Status: complete 2026-11-30, pending independent verification (see PROGRESS.md and VERIFICATION.md).

- **Base:** 19cbdd8, the synchronization checkpoint on `sprint/cost-reconciliation`. 6.3 (CS-605, CS-607, CS-613 and the CS-612 amendment) awaits independent verification.
- **Branch:** `sprint/customer-presentation`.
- **Limits:**
  - no merge, deploy or GitHub synchronization until instructed;
  - selling-price standards, signed agreements and production-release safeguards preserved;
  - no native mobile functionality. The presentation data is kept reusable by Cabinet Studio Mobile, without widening scope.

## Changes between the reviewed commit 74a9e14 and the checkpoint 19cbdd8

| Commit | Files | Change |
|---|---|---|
| 19cbdd8 | `docs/development/PROGRESS.md` (+14 lines) | The GitHub synchronization checkpoint: GitHub blocked (403, authentication), local history verified linear, the bundle exported, the next action |

There's exactly one commit, and it's documentation only. No source, test, fixture, price or release code changed, so 6.3's verification evidence still applies as delivered. Check with `git diff --stat 74a9e14 19cbdd8`.

## Scope (BACKLOG 6.4: CS-610, P5-01–08 acceptance, approved visuals and alternative revision provenance; gate: PDF, offline and portal version tests)

1. **CS-610: professional presentation output**
   - **Cover:** a featured picture of the project (chosen by the owner, or the first model rendering of the first design shown).
   - **Layout:** page density and visual hierarchy improved. Each design's scope and materials sit side by side, the comparison carries each design's picture, and elevations go two to a page. Nothing is split across pages.
   - **Representative fixtures:** the Ellery and Novak sample packages, made with real model renderings from the app's own renderer in a test browser, as HTML and PDF.
2. **Alternative and revision provenance**
   - **The design reference:** every design shown carries one. It's a short, readable form of the revision fingerprint used by approvals and releases, and appears on the cover, the design's pages and the fine print. A presentation has its own reference and issue date.
   - **The portal:** its priced designs carry the same reference.
3. **Approved visuals**
   - **Current pictures only:** a picture rendered from an earlier version of a design is left out of what the customer sees, and the owner is told which and why. AI pictures still appear only beside their model rendering.
   - **The record:** the presentation log records exactly what was shown (designs, their references, pictures).
4. **P5-01 to P5-08 acceptance:** checked at output level, in the generated presentation, proposal and portal text, not only in unit tests.
5. **Privacy, offline and PDF**
   - **Privacy:** no costs, labor, margins, markups, manufacturing instructions, suppliers, credentials or internal alternatives. The check covers HTML, PDF text, SVG, image metadata and free text.
   - **Offline:** nothing is fetched.
   - **PDF:** Letter, with nothing clipped or split.
   - **Phone and desktop layouts.**
6. **A reusable contract:** the customer presentation data (`CustomerPresentation`) is a versioned, serializable, customer-safe structure, and a JSON copy goes with the package, so the iPad's Presenting mode can later reuse it. It's documented; no mobile code.

**Out:**
- new presentation features (interactive 3D in the package, new comparison kinds);
- navigation changes (6.5);
- rendering engine changes;
- proposal and agreement wording;
- price changes.

## Acceptance

- **Fixtures:** the representative HTML and PDF fixtures have a cover picture, model renderings, design references and denser pages. The PDF pages are reviewed as images.
- **Visuals:** a stale picture never reaches a customer document, and an internal alternative never does either (name, picture, price, reference).
- **Checks:** `check:presentation` (new) covers the items above. `check:browser-present`, `check:phase5`, `check:phase6`, `check:portal5` and `check:portal` still pass. The selling estimates of the ten benchmarks are unchanged.
- **Documents:** the registers, PROGRESS.md and the delivery ZIP (HTML and PDF presentations, screenshots, sanitized source, an incremental bundle, patches and evidence).
