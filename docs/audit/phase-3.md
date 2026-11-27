# Cabinet Studio: Phase 3 implementation

Branch `phase-3`, from `6bb9fe2`. Not merged into main or live until the owner approves. The portal changes in Group 1 also need a deploy, which needs the owner's go-ahead.

## Commits for review

| Commit | Group | What |
|---|---|---|
| `831716c` | 1.5 | Portal: invoices and payments can't be made twice; a cut-off signing catches up. Adds the failure-injection tests. |
| `9908be2` | 1.7 | Portal text-file tools reach only Cabinet Studio's job files in client folders; revisions are checked against their file. |
| `0c2156d` | 1.1–1.3 | A newer version's design is read-only here; connector saves are labelled; documents that didn't save are marked. |
| `56686fc` | 1.6 | Browser tests: storage full, conflicting saves, partial failure, newer design, connector fallback. |
| `3f3f892` | C1, C2, C3, C5 | Group editing (shared property list), Match properties, arranging, locks. |
| `7d43497` | C4 | Assemblies with rules for changing width. |
| `1e1c251` | C6 | Design alternatives. |
| `041cd85` | C7 | Command search with favorites; browser test of the design tools. |
| `c9e1992` | Performance | Design checks cached per design object; benchmark of repeated checks. |
| `3841e9a` | D1–D5 | Drawing QA, print scale, dimension edits, job-wide revisions, installation set. |

## Test results at `3841e9a`

All tests use the sample kitchen or synthetic jobs. Connectors, QuickBooks and Dropbox are stand-ins. Nothing is published or sent, and no financial transaction is created.

| Suite | Command | Result |
|---|---|---|
| Model checks | `npm test` | All passed |
| Audit regressions (Phases 1–3) | `npm run check:audit` | 100 / 100 |
| Portal failure injection | `npm run check:failures` | 18 / 18 (against the previous worker: 8 fail, including duplicate deposit, final and payment) |
| Design tools | `npm run check:design` | 72 / 72 |
| Drawings | `npm run check:drawings` | 43 / 43 |
| Browser: saving | `npm run check:browser` (after `npm run build:preview`) | 16 / 16 |
| Browser: design and drawings | `npm run check:browser-design` | 13 / 13 |
| Browser rehearsal (every tab) | `npm run rehearsal` | Passed |
| Types, app and portal | `npx tsc --noEmit -p .`, `npm run check:portal` | Clean |

Benchmarks (`npm run bench`, milliseconds, median):

| Project | Quote | Checks (fresh design) | Checks, 5 panels | Shop drawings | Customer drawings |
|---|---|---|---|---|---|
| Sample kitchen | 16.0 | 5.6 | 4.8 (was 22.4) | 105.8 | 18.4 |
| Three rooms | 41.2 | 13.7 | 13.2 (was 67.6) | 60.0 | 108.4 |
| Stress (55 cabinets) | 80.5 | 123.9 | 123.8 (was 564.9) | 471.7 | 160.3 |

## Group 1: reliability

1. **Newer-version designs.** A design whose schema is newer than this copy of the app is never saved over.
   - Save offers a separate copy in the same folder, written at this version's schema.
   - The top bar says "Newer design: read-only here".
   - Browser test: the original is untouched and the copy is version 3.
2. **Connector fallback.** The portal path is atomic: Dropbox `mode: update` with the known revision, so the check and the write happen in one step. The connector path checks the revision and then writes, which leaves a gap.
   - The save note and the top-bar status say when the connector was used.
   - The fallback only happens when the portal is unavailable, not allowed, or has no Dropbox connection.
   - A conflict from the portal is passed on, never retried through the connector.
   - A file outside the portal's folders falls back for that file only.
   - Unsafe overwrites are prevented where the platform allows. The connector has no conditional write, so its small window remains, and is now stated.
3. **Partially failed saves.** The design is written first.
   - Documents that a save meant to write but didn't are stored on the job (`dropbox.stale`).
   - They are shown as out of date in the documents table and the top bar ("Documents out of date · retry"), and retried by the next save.
   - A document written before the latest design save says so.
4. **IndexedDB.** Evaluated and not adopted for now.
   - The largest real design on hand is 366 KB. The recovery-copy limit of about 1.5M characters holds roughly four copies of it, and dozens of typical jobs.
   - The working copy always takes precedence: copies are dropped first when storage fills.
   - Moving to IndexedDB would mean making the snapshot API asynchronous and migrating stored copies, for little gain at today's sizes.
   - Revisit if typical designs pass about 500 KB. Dropbox version history now gives deep history anyway.
5. **Portal failure injection** (`scripts/check-failures.ts`). The worker runs against an in-memory store that fails on cue, with a QuickBooks stand-in that replays `requestid`s.
   - Covered: signing cut off after the invoice was made; a double-tapped signature; deposit and final invoices retried after a failed save; QuickBooks down; a check recorded twice; a change order approved twice; drawings with a lost piece; Dropbox down for the signed copy.
   - The fix: every QuickBooks create carries a `requestid` derived from what the request is (this job's deposit on this agreement version, its nth final of this amount, this change order, the nth payment on an invoice).
   - A deposit requested again returns the existing one.
   - `job_status` makes the deposit for a signing that was cut off before the invoice.
6. **Browser tests** (`scripts/browser-saves.ts`):
   - storage full;
   - a save meeting another device's save (declined, then okayed);
   - partial failure and retry;
   - newer design;
   - connector fallback.
7. **Authorization review.**
   - **Shop tools.** The portal's shop tools sit behind a capability URL: the first 40 hex characters (160 bits) of SHA-256 of the `SHOP_KEY` secret. There is no second factor, and anyone with that URL has every shop tool.
     - **Proposed:** an optional bearer header checked alongside the path, and a documented `SHOP_KEY` rotation, which changes the URL.
   - **Text-file tools.** They now reach only Cabinet Studio's four job files (design, client info, quote, orders), in a client folder under `/CJC/Jobs`: stage, then client, or one more level for a stage's own subfolders.
     - Paths with `.` or `..`, and other files, are refused before Dropbox is asked.
     - `read_file_revision` reads by `rev:`, which on its own would reach any file in the Dropbox. The revision must now be one of that file's own.
   - **Client isolation.**
     - Every client route resolves the job from its 144-bit link token: page, agreement, drawings, 3D model, images, visits, comments, sign, cancel, change orders.
     - Images must be listed on that job. Change orders and visits must belong to it.
     - Shop documents (license, insurance) are shared with every client by design.
   - **Headers** (Phase 2): `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `noindex`, `no-referrer`, `no-store`. Headers alone don't make the app secure; the items above are the substance.
   - **Not deployed yet:** the `requestid` and path restrictions are in the worker source and tested, and wait for the owner's go-ahead to deploy.

## Group 2: design productivity

- **One property list** (`model/cabinetProps.ts`): construction, doors, drawers, hardware, materials, finish, trim, top, face rows and sizes.
  - Each property is read and written as a patch on the one thing it covers.
  - The Inspector's construction section (`Overrides.tsx`) now uses it for one cabinet or several, with "mixed" shown where they differ. The group panel uses the same component, so there's one implementation, not two.
  - The single-cabinet Inspector keeps its specialised editors: rows, mantels, bases and the rest.
- **Group edits** are one undo step. The picked cabinets are checked afterwards and blocking problems are reported. Tests: byte-identical untouched fields, one-step undo and redo, in the model and in the browser.
- **Match properties.** Pick the source, then tick categories or single properties.
  - Sizes and face rows are copied only when ticked.
  - Names, walls and placement are never copied.
  - Locked sizes stay and are named.
- **Arrange** (`model/arrange.ts`):
  - align tops, bottoms, centers, fronts or backs;
  - rails and drawer fronts across cabinets side by side (same height, same row count; locked rows respected);
  - equal gaps;
  - packed together;
  - equal widths;
  - a run fitted between two ends, equally or in proportion.

  Operations are all or nothing, in sixteenths, and a fitted run adds up exactly. Impossible requests change nothing and say why.
- **Locks:** a cabinet's width, height and depth, and a row's height, in the Inspector and the group panel. The arrange tools, assemblies, Match properties, group size edits and the Inspector's fill/equal buttons respect them.
- **Assemblies** (`model/assembly.ts`). Cabinets are grouped into columns (stacked cabinets share one).
  - Each column is fixed or flexible, with a minimum and maximum. Flexible columns can share an equal-width group, and an assembly can be symmetric. Fixed pilasters and mantels are the default.
  - Resizing keeps fixed columns and the gaps between columns, shares the rest in proportion, and refuses with a reason when a rule can't hold.
  - Assemblies are saved in My cabinets, with `cab` kept for older copies of the app. Placing one gives every cabinet and row new ids and names, and the job keeps the rules so it can be resized later. Locked widths count as fixed.
  - Tests: bookcase wall with pilasters, mudroom with an upper over the bench, fireplace built-in round a fixed mantel, closet with a drawer tower.
  - Shared tops and moulding are the cabinets' own properties and carry through a resize unchanged.
- **Alternatives** (`model/alternatives.ts`). Packed like rooms: the alternative on screen is the project's own fields, so pricing, the cut list, orders, drawings, checks and release read only that one.
  - With alternatives, the fingerprint includes which one is on screen. Published proposals, drawing sets and releases record the alternative's id and name.
  - Tests cover price, cut list, hardware and Eagle orders coming from the alternative on screen only.
- **Command search** (⌘K or Ctrl+K): presets, My cabinets, assemblies, tabs, views, wall picks and actions. Every typed word must match. Starred commands come first, stored on this device. No toolbar was added.

## Group 3: drawings and engineering

- **QA (D1).** `drawings/qa.ts` reads the finished sheets, which are true-scale SVG in paper inches, with clip paths applied.
  - **Blocks:** anything past the border; a view drawn at a scale other than the one listed; a title block stating the wrong scale; a scale bar that doesn't measure what it says.
  - **Warnings:** overlapping dimension figures; labels running into the title block; a run of dimensions with no overall.
  - **Notes:** custom dimension text; orphaned edits.
  - The Drawings tab lists findings by sheet, with a link to each sheet.
  - Text widths are estimated (0.55 × size per character), so only clear overlaps are reported.
  - Positions inside HTML tables and notes aren't paper inches, so they're out of scope.
  - On the sample kitchen every set, letter and tabloid, has nothing that blocks. On real jobs it finds real problems: long callouts and profile captions off the letter sheet.
- **Revisions (D2).**
  - `issueJobRevision` puts every room on one revision number, with each room's own changes ("No changes in this room" otherwise).
  - Changed cabinets are marked by tag and kept by permanent id (`revChanges` now returns ids).
  - Issues are recorded on the job with the fingerprint and alternative. Earlier issues are kept, and the customer set as issued is saved to the client's folder under `Drawings issued`.
- **Dimension edits (D2).**
  - Typed text prints in italics, so it's never taken for a measured size.
  - Edits are keyed by the dimension's geometry, so a changed dimension never shows outdated text. Such edits are listed as orphaned, with options to move them to the nearest dimension in the same view and direction, or remove them. The existing reset and "Reset all dimensions" remain.
- **Installation set (D3).**
  - Floor plan, then each wall in a new install mode: the shop dimensions, plus every cabinet edge measured from the left corner, and set heights above finished floor.
  - Notes for each wall: placement, heights, fillers, scribes, blocking, pulls, power for lighting and appliances, and field cuts.
  - No box parts.
- **Dimensioning standards (D4).**
  - Customer: overall sizes and openings.
  - Shop: chains, heights and set heights.
  - Install: shop plus measurements from the corner, and heights above finished floor.
- **Print verification (D5).**
  - A scale bar on every sheet whose views share one scale.
  - "As noted" in the title block when they don't (each view already labels its own).
  - Tests check, from the SVG on letter and tabloid, that each view's drawn scale matches the scale bar.
- **Performance.** Design checks are cached per design object, which is safe because the store never edits a design in place. Five panels now cost one check.
  - The Drawings tab builds each set once and shares it across its three panels.
  - Prices are not cached, because they also read the shop's price book.

## Unresolved, and trade-offs

- **Portal deploy pending:** the `requestid` change and the path restrictions are tested but not live.
- **G-code headers and tool changes** for each machine maker still need confirmation from those makers (carried over from Phase 2).
- **Connector fallback:** a small non-atomic window remains when the portal is unavailable. It's stated in the app.
- **Shop tool authentication:** a capability URL only. An optional second factor is proposed.
- **Drawing QA limits:** text width is an estimate, and HTML tables aren't measured.
- **Missing overall dimensions** are only checked on elevations and plans.
- **Assemblies:** placed members can still be moved one at a time. A resize keeps the left end where it is and re-spaces the columns.
- **Alternatives:** the client, quote settings, contract and portal are job-level and shared between alternatives.
- **Command search** uses `window.prompt` to name a new alternative, as the room tabs already did.
