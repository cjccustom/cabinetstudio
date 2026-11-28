# Cabinet Studio: independent audit, phase 2

Reviewed from commit `2403756`. Work for this phase is on branch `audit/phase-2`. Main and the live
app are unchanged until it's approved.

## Commits for review

| Commit | What |
|---|---|
| `9cbbd3b` | **A.** Release, approvals and field checks cover every room. Old boolean OKs now have to be confirmed again. The design fingerprint is kept with drawing sets too. |
| `5fa0b5a` | **A.** CNC: the G-code reader handles or names every mode; tool and machine settings are range-checked; optional bed size; every part needs an outline. |
| `5bbbfae` | **B.** Saving: the design file is written first; conflicts between devices are detected; partial failures are reported; save status shows in the top bar; leaving with unsaved changes asks first; explicit schema version. |
| `e576b2c` | **B.** Recovery copies on the device; backup and restore of the shared shop data; tests B1–B5. |
| `f3e2fed` | **K.** Benchmarks (`npm run bench`). |

| `4c613c6` | **B-P1 and B-P2, done.** Job files are saved through the portal over themselves, so Dropbox keeps every version. The revision is checked in the same step. Clients shows earlier versions in Dropbox. Falls back to the connector if the portal isn't available. Tests B6. |
| `0a9c1b5` | **B-P4, done.** Client pages send `frame-ancestors 'none'`, `X-Frame-Options: DENY` and `nosniff`. Test B7. Confirmed live on the deployed portal. |

Merged to main and live: Cabinet Studio version 311, with the portal deployed. The audit suite now has 98 checks.

`5bbbfae` and `e576b2c` belong together. `5bbbfae` imports `src/snapshots.ts`, which only arrives in
`e576b2c`, so check out `e576b2c` to build them.

## Test results at `f3e2fed`

| Suite | Command | Result |
|---|---|---|
| Model checks | `npm test` | All passed |
| Audit regressions (Phase 1 + 2) | `npm run check:audit` | 87 of 87 passed |
| Types | `npx tsc --noEmit -p .` | Clean |
| Portal types | `npm run check:portal` | Clean |
| Browser rehearsal | `npm run rehearsal` | Passed: every tab, no crashes, no NaN |
| Real-job price regression (Phase 1) | Totals on 30 saved designs vs `26c02ba` | Identical |

All automated tests use the sample kitchen and synthetic projects. The Dropbox connector is stubbed.
No customer record is used, and nothing is published or sent.

---

## A. Remaining Phase 1 issues (done)

**Multi-room validation: confirmed, fixed in `9cbbd3b`.**
- **What was wrong.** `designFingerprint`, `fieldChecks` and `releaseStatus` only read the room on screen.
- **Fingerprint.** It now covers every room, in id order, with room names and the job-wide work. A
  one-room job is fingerprinted exactly as before, so fingerprints already stored still match.
- **Field checks.** They come from every room. With several rooms, each id starts with its room's id
  and each label with the room's name.
- **Old measurements.** A measurement saved under a plain id carries over only where that id belongs
  to a single room. A back wall measured before the split is not credited to either room.
- **Drawing revisions.** These stay per room, by design (drawings are a room field). Each drawing set
  sent for review now keeps the job's fingerprint by portal version. The portal status says when the
  design has changed since the set went out, or since signing.
- **Tests: check-audit A1–A4.**
  - The fingerprint doesn't change when the room on screen changes.
  - An edit in a room that isn't on screen changes it.
  - Field checks cover both rooms with unique ids.
  - An unmeasured wall in either room holds the release.
  - An ambiguous old measurement isn't carried over.
  - An edit in another room after release asks for a release again.

**Legacy OKs: confirmed, fixed in `9cbbd3b`.**
- **The issue.** A plain `true` is no longer accepted. The row says "Marked OK before OKs kept their
  numbers: tick again to confirm". One tick stores the measured and design numbers.
- **The trade-off.** Jobs that relied on an old OK will show as waiting until it's ticked again. This
  was chosen over silently stamping today's numbers, which could bless a value that had already moved.

**CNC validation: confirmed, fixed in `5fa0b5a`.**

| Concern | Before | Now |
|---|---|---|
| G91 incremental | Treated as absolute | Positions accumulated correctly |
| G20/G21 partway through | Ignored | Converted to the program's units, and named |
| G2/G3 arcs | Read as a straight line, silently | Read as a straight line and named |
| G18/G19, G41/G42, G55–G59, G53, G28/G30, G92, G81–G89, unknown G | Ignored | Each named. The preflight blocks the program. |
| Tool numbers | Only `dia > 0` and feeds checked | Every CNC and tool number must be finite and in range. Tool pockets must be unique. Warnings past normal limits. |
| Machine bounds | Sheet bounds only | Optional cutting area; a sheet bigger than it blocks |
| Operation completeness | Missing tool or narrow pocket blocked | Also: every part on a sheet must have an outline |
| Tool compensation | Centre paths computed in Cabinet Studio | Unchanged. G41/G42 in a program is named, and checks assume centre paths. |

The CNC toolbar now says the checks test the program against the sheet and settings, and don't
replace proving the post on the machine. Tests: check-audit A5 (reader) and A6 (settings, bed,
completeness).

**Still open (needs the machine makers):**
- the header line for each post (G90/G21/G17 and so on);
- confirming that Post A changes tools on `T` alone.

These must not be guessed.

---

## B. Data reliability and recovery

**What was already there:**
- Every change is saved to this device (`store.ts`).
- The design being replaced is backed up (`BACKUP_KEY`).
- Saving to Dropbox is manual.
- The job is saved before switching clients, and the switch is refused if that save fails.
- "Unsaved changes" shows on the Clients tab only.
- A reload from Dropbox asks first.
- Shop data lives in the artifact database, with an error message on a failed write.

**Confirmed issues, now fixed:**
1. **A failed save on this device passed silently.** The `catch` was empty. It now shows "Not kept on
   this device" in the top bar. When storage is full, the working copy takes room from the recovery
   copies.
2. **Unsaved Dropbox changes were only visible on the Clients tab.** Save status is now always in the
   top bar, as a button when there's something to save or retry. Leaving the page with unsaved changes
   asks first. The saved signature survives a reload, so a reopened page doesn't call a saved design
   unsaved.
3. **No conflict detection.** Opening a job records the design file's Dropbox revision. Saving checks
   it first. If another device saved in between, nothing is written until you okay it.
4. **Multi-file save order.** The client sheet used to be written before the design. A failure on the
   design left a newer sheet beside an older design. Now:
   - the design is written first;
   - a later failure leaves the design saved and names the file that didn't make it;
   - only files actually written are marked saved.
5. **No schema version.** `schema.ts` now defines version 3, with a log of what each version changed.
   - Older files are brought up to date as they open.
   - A file from a newer Cabinet Studio keeps its number and is flagged in the top bar. This covers a
     rolled-back update.
6. **One backup only.** Recovery copies are now kept: every 10 minutes while editing and before a
   design is replaced. At most 12 copies and about 1.5M characters, openable from Project file.
7. **No shop-data backup.** Back up shop data (Job & clock) downloads every shared collection and
   setting as one file. Restore shows what it will add and replace, and never deletes anything.

**Confirmed, proposed (not yet changed):**
- **B-P1. Replacing files deletes then recreates them** (`dropbox.writeFile`). Dropbox's version
  history for the file restarts with each save, so older copies are only in Deleted files.
  - Proposal: overwrite in place. The portal Worker already uploads with the Dropbox API (`dbxUpload`)
    and can use `mode: update` with the known revision. That gives true version history and atomic
    conflict detection.
  - Needs a portal deploy, with your approval.
- **B-P2. Version history in the app.** Once B-P1 is in, list the design file's Dropbox revisions and
  open or restore one (Dropbox `list_revisions`, through the portal).
- **B-P3. Portal publishing and signing recovery.** Publishing is already resumable: drawings go in
  numbered parts, and a signed copy catches up on the next status check. Proposal: add an end-to-end
  test against a local Worker (miniflare) with failures injected between parts.
- **B-P4. Security headers on client pages.**
  - Pages already send `no-store`, `noindex` and `no-referrer`.
  - Links carry 144-bit random tokens.
  - The shop's connector address comes from the `SHOP_KEY` secret.
  - Missing: `Content-Security-Policy: frame-ancestors 'none'` (stops another site framing the
    signing page) and `X-Content-Type-Options: nosniff`. A small portal change; needs a deploy.

**Security check (`f3e2fed`):**
- No credentials are in the repository or its history. I searched for common key patterns and private
  keys.
- The portal reads its secrets from Cloudflare secrets: SHOP_KEY, the QuickBooks, Dropbox and email
  keys, and the KV binding.
- `.gitignore` covers builds only; there are no env files.
- The review build is scrubbed (Phase 1).

**Acceptance and tests:**
- Done:
  - check-audit B1–B5;
  - the rehearsal for the top bar.
- Still to add:
  - a browser test that fills storage and checks "Not kept on this device";
  - a test of the conflict prompt with a stubbed connector.

---

## C. Design workflow efficiency

**Existing:**
- **Picking several cabinets.** Shift-click; pick by wall, everything that reaches the ceiling, floor
  cabinets, or cabinets that take a light rail.
- **Group panel.** Move together by a step or to the run's ends; raise or lower; case plywood; light
  rail, base and crown on all of them, with "(mixed now)" shown where they differ; finish for the group.
- **My cabinets.** A saved cabinet library, shared by the shop.
- **Keyboard.**
  - Undo and redo.
  - Arrow keys nudge by 1/16″, or 1″ with Shift.
  - Delete removes the selection.
  - ⌘D duplicates.
  - Escape lets go of the selection.

**Missing:**
- editing other properties for a group (only the ones above can be set);
- match properties;
- equal spacing or distribution;
- alignment tools;
- dimension locks;
- multi-cabinet assemblies;
- design alternatives;
- a command search;
- favourites, apart from paint colours.

**Proposals, by time saved on typical built-ins:**

| # | Proposal | Value | Depends on |
|---|---|---|---|
| C1 | Group property editor: every inspector field for the group. Shows "mixed" where values differ; changing one field touches only that field (a patch, never a whole cabinet). | High | Field list from the Inspector |
| C2 | Match properties: pick a source, then choose which groups of properties to copy (box, face frame, rows, doors and drawers, trim, finish). | High | C1's patch model |
| C3 | Distribute and align: equal gaps or equal widths across a run between two fixed ends; align tops, bottoms or fronts. | High | Run model (`layout.ts`) |
| C4 | Assemblies: save a group as one reusable unit. Each cabinet is marked fixed or flexible in width, and the flexible ones share any change to the overall width. Builds on My cabinets. | High | C1, C3 |
| C5 | Dimension locks on a cabinet (width, height, a row height), respected by C3, C4 and auto rows. | Medium | C3 |
| C6 | Design alternatives: named copies of the room inside one job (like rooms), with one marked for the proposal. | Medium | Rooms machinery |
| C7 | Command search (⌘K) over presets, saved cabinets, assemblies and actions; favourites pinned. | Medium | None |

**Acceptance, for each proposal:**
- an undo test;
- a test that untouched fields stay byte-identical;
- the rehearsal extended with a group edit;
- for C3 and C4, model tests that widths add up to the run to 1/16″.

---

## D. Drawings and engineering

**Existing:**
- Customer, shop and cut-list sets, each a separate document (Phase 1: cut lists on letter paper).
- Letter and tabloid sizes, with set font sizes.
- Hand edits: dimensions can be moved, re-texted, hidden or added; there is a reset for one dimension
  and "Reset all dimensions".
- A revision list and change triangles.
- Detail sheets, an installation notes block, a schedule sheet, isometric views.

**Confirmed issues:**
- **D-I1. Dimension edits are keyed by where the dimension measures** (`draw.ts` `dimId`: view,
  direction and extents to 1/16″).
  - Stale text can't show on a dimension whose length changed.
  - But the edit is silently dropped and still counted in "Reset all dimensions".
  - Fix: list orphaned edits, offering "remove" or "reattach".
- **D-I2. Revisions are per room** (drawings are a room field), but the customer set covers every
  room. A revision issued in one room doesn't mark the others.
  - Fix: issue a revision for the whole job; the room revBases are taken together.
- **D-I3. No automatic check of the drawings.** Nothing tests for overlapping text, content clipped
  at the sheet edge, or required dimensions missing.

**Proposals:**

| # | Proposal | Value |
|---|---|---|
| D1 | Drawing QA run after building a set: text boxes overlapping, anything outside the sheet frame, views without overall dimensions. Reported per sheet; same report in the browser and in tests. | High |
| D2 | Job-wide revision issue (D-I2) and orphaned-edit list (D-I1). | High |
| D3 | Installation set: wall elevations with layout lines, scribe, filler and blocking locations, and the hardware list per cabinet. The parts exist in `installNotes` and `hardwarePlaces`. | High |
| D4 | Separate dimension standards per audience: customer (overall and openings), shop (parts and rows), install (from wall corners and the floor). A set of options per set rather than per view. | Medium |
| D5 | Print-scale check: each view's stated scale against its actual size on letter and tabloid, plus a printed 1″ scale bar. | Medium |
| D6 | Templates: title block fields and logo, notes, which sheets go in each set. | Low |

**Acceptance:**
- D1 runs on the sample and on synthetic multi-room jobs with zero findings, and is a test.
- D2 adds model tests for orphaned edits and for a job-wide revision.

---

## E. Rendering and visualization

**Existing:**
- Real-time 3D in three.js: walls toggle, plain mode, open doors, framing, walk mode.
- A path-traced photo render with day and evening moods, from views saved with **Save this view**.
- A Gemini finishing pass on top of the photo render, whose prompt says to change nothing about the
  cabinetry.
- Renders store the design key and are marked out of date when the design changes.

**Findings:**
- **E-I1. AI renders can change geometry.** The prompt asks Gemini not to, but nothing checks the
  result. Proposals:
  - label AI-finished images as "AI-finished" wherever they're shown or sent;
  - keep the path-traced original beside each one;
  - an optional overlay comparison (edges of the original over the AI image).
- **E-I2. GPU resource disposal.** It's handled in the photo renderer (21 dispose calls). A cancel of
  a running photo render should be confirmed in a browser test.
- Proposals:
  - fast and presentation settings as two named presets;
  - lighting presets beyond day and evening;
  - a finish comparison (the same view across 2–3 finishes);
  - grain direction from the part (texture rotated along the part's length);
  - a render queue: saved views already queue in "Photo render all".

**Priority:** E-I1 labelling is high, because it's disclosure to the client. The rest are medium or low.

---

## F. Furniture builder

**Existing:**
- **Part builder.** Custom shaped parts: outlines with arcs, cut through a thickness; a full-size
  template, DXF, 3D and drawings; saved to the shop library.
- **Furniture builder.** Tables, benches, stools, beds and case pieces, from a gallery; priced
  (`designPrice`) and added to a job (`addToJob`), where they're proposed and drawn.
- **Case pieces.** Their own parts list, rows and estimate.

**Gaps:**
- joinery isn't defined as data (it appears in part notes);
- rough vs finished sizes aren't separated for solid wood;
- no wood-movement check;
- no exploded assembly drawing;
- furniture parts don't go to the CNC export.

**Proposals:**
1. A joinery record per joint (mortise and tenon, dowel, dado, domino) that adds length to parts and
   labor to the estimate.
2. Rough stock (thickness and length allowance) on solid-wood parts, feeding the Solid wood tab.
3. A cross-grain warning (a solid top captured across the grain wider than X).
4. Shaped parts and furniture panels into the CNC part list.

A general CAD system isn't needed.

---

## G. CRM and business dashboard

**Existing:**
- **Clients.** Stages as Dropbox folders (To quote, Sold, In Progress, Completed and so on), the
  client sheet, the portal panel.
- **Money.** Receivables by month, with expected dates.
- **Job & clock.** Jobs, time by phase, to-dos (started from the design), estimate vs actual.
- **Portal status.** Views, signature, invoices, change orders, comments.

**Proposals:**
- **G1. A dashboard tab built from what's already there**, no new storage:
  - jobs by stage;
  - what each job is waiting on (from `releaseStatus`, design checks, open portal actions, unpaid
    invoices);
  - payments due in the next 30 days (Money);
  - this week's appointments;
  - unread comments.
- **G2. Separate sales stage and production stage** on the shop job (now one status).
- **G3. An activity history per job**, appended on: publish, sign, invoice, payment, release, order
  copied, save conflict.
- **G4. Selection deadlines** on the client's picks (H2).

Dropbox folders stay as they are.

---

## H. Customer portal

**Existing:**
- the proposal, with options and its version;
- a typed signature with the cancellation notice;
- the signed copy saved to Dropbox;
- drawings for review, with comments;
- a 3D model with comments and choices;
- appointments and a calendar feed;
- change orders, signed or declined;
- invoices through QuickBooks;
- replacing a signed proposal, with undo.

**Findings:**
- **H-I1. Approvals.** Drawing sets weren't tied to a design version. Fixed in A: the fingerprint is
  now kept per drawing set. Approvals of drawings (not just comments) are still proposed.
- **H-I2. Partly finished operations.** Multi-part uploads resume, and the signed copy catches up.
  Proposed: the miniflare test in B-P3.

**Proposals:**
- **H1.** Approval of a specific drawing set.
- **H2.** Selections with deadlines and the price change shown before the client confirms (the price
  effect already exists in `selections.ts`).
- **H3.** A client timeline from the schedule and appointments.
- **H4.** Outstanding client actions at the top of their page.
- **H5.** Care and warranty documents in the shop profile's documents.
- **H6.** Security headers (B-P4).

---

## I. Financial management and estimating

**Existing:**
- Job & clock compares estimated with actual hours by phase, shows $/hour per job, and reports
  history.
- The quote carries:
  - material lines, now with price status;
  - Eagle's quotes in place of estimates;
  - the painter's quote or an allowance;
  - a markup and a multiplier.
- Money shows receivables.
- QuickBooks invoices through the portal.

**Proposals:**
- **I1. Actual costs per job.** Material and subcontractor costs entered or imported from QuickBooks
  bills, against the estimate's lines.
- **I2. True margin.** Direct labor at cost plus allocated overhead (a shop rate per hour), against
  the price.
- **I3. Labor calibration report.** Actual against estimated hours by task and category across
  finished jobs, with suggested standards. **Shown only; never applied without your approval.**
- **I4. Date and source on every price.** Price-book entries record when they were checked, and lines
  older than N days are flagged. Builds on Phase 1's price status.
- **I5. Payables and cash flow.** Committed purchases (Eagle, hardware, lumber) with expected dates
  beside receivables, for a cash-flow forecast. QuickBooks stays the system of record; Cabinet Studio
  reads from it and doesn't post entries except invoices, as now.

---

## J. Scheduling and production

**Existing:**
- the payment schedule;
- appointments;
- the shop clock;
- the offcut inventory, used first by the cut diagrams;
- table saw and CNC layouts kept separate (Phase 1);
- release gating orders.

**Proposals:**
- **J1. A capacity view:** estimated hours per job by phase, against available shop and install hours
  per week.
- **J2. Supplier lead times** (Eagle, hardware, lumber) giving order-by dates from the install date.
- **J3. Part and cabinet tracking:** a status for each cabinet (cut, assembled, finished, installed)
  from the existing part numbers.
- **J4. Remakes:** reorder one part or front with a reason, kept with the job.

These depend on G2 (the production stage) and I5 (commitments).

---

## K. Performance and usability

**Benchmarks** (`npm run bench`, at `f3e2fed`; container CPU; milliseconds, median):

| Project | Cabinets | File KB | Open | Quote | Checks | Fingerprint | Sheet layout | Shop drawings | Customer drawings |
|---|---|---|---|---|---|---|---|---|---|
| Sample kitchen | 11 | 5 | 0.1 | 15.5 | 6.0 | 0.4 | 6.2 | 80.4 | 24.9 |
| Three rooms | 33 | 12 | 0.2 | 56.7 | 16.1 | 0.1 | 16.0 | 91.9 | 122.6 |
| Stress (5× cabinets) | 55 | 18 | 0.1 | 77.6 | 118.3 | 0.1 | 35.8 | 502.6 | 220.7 |

Heap used: 22 MB.

**Findings:**
- **K-I1. Design checks scale badly.** They grow faster than the cabinet count (118 ms at 55 cabinets)
  and are recomputed on every change in several panels. Fix: compute once per change in the store, and
  index the overlap check by wall.
- **K-I2. Shop drawings at 55 cabinets take 0.5 s.** Fine for an export, but they shouldn't run while
  editing. To confirm in a browser profile.

**Proposals:**
- **K1.** Extend `npm run bench` to the browser: app start, opening a project, 3D frame time, photo
  render time, with Playwright.
- **K2.** Extend the rehearsal into end-to-end journeys on desktop, iPad and phone viewports:
  - design a built-in;
  - quote;
  - publish, using a stubbed portal;
  - release;
  - CNC export.

---

## Implementation plan

Each group is small and testable. The Phase 1 reliability work is done above.

1. **Reliability, part 2.**
   - B-P1 (overwrite in place, with real Dropbox version history), then B-P2 (history in the app).
   - B-P4 (security headers).
   - Both need a portal deploy.
2. **Quick wins.**
   - Drawings: D2 (orphaned dimension edits, job-wide revisions) and D1 (drawing QA).
   - Rendering: E-I1 (label AI-finished images).
   - Performance: K-I1 (checks computed once).
3. **Design efficiency:** C1 group property editor → C2 match properties → C3 distribute and align →
   C4 assemblies → C5 locks → C7 command search → C6 alternatives.
4. **Business view:** G1 dashboard and G2 split stages; then I4 price dates and I3 calibration report
   (report only).
5. **Portal:** H1 drawing approvals, H2 selections with deadlines, H4 client actions, H3 timeline.
6. **Money and production:** I1/I2 actual cost and margin, I5 payables and cash flow; J1 capacity,
   J2 lead times, J3 tracking, J4 remakes.
7. **Engineering depth:** D3 installation set, D4/D5 dimension standards and scale check; F1–F4
   furniture joinery, rough stock and CNC.
8. **Tests throughout:** K1 browser benchmarks and K2 end-to-end journeys.

Every change to a price, a labor standard or shop data stays a proposal until it's approved.
