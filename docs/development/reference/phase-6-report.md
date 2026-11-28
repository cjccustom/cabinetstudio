# Phase 6: completion, quality assurance and workflow refinement

Branch `phase-6`, from main at `1f2f6b1` (published as Cabinet Studio version 316 with the portal deployed). Fictional data and simulated integrations only.

- **Nothing in Phase 6 has been deployed or published.** The live app and portal are as they were at version 316.
- **Phase 6 isn't complete or accepted.** It's ready for independent review. The requirement-by-requirement status is in [phase-6-matrix.md](phase-6-matrix.md).

## Commits

| Commit | Group | What |
|---|---|---|
| 23e2f7d | 1 | Cabinet Studio without WebGL: 3D views fall back to drawings and say why; graphics failures don't stop the app |
| 2e2417e | 2 | The independent review's findings P5-01 to P5-08, each reproduced and fixed |
| e70cf56 | 3–5 | Engineering for beds and case pieces; more joinery; repeated and mirrored components; true shapes in the exploded view; labelled outlines |
| 96e44a1 | 9 | Reusable drawing templates (D6) |
| be8f898 | 7 | Presentations print to PDF; print layout |
| cfb5be6 | 11 | Ten engineering and estimating benchmarks |
| (final) | 12–15 | Review package (2D copy, benchmarks, presentations, test results), report and matrix |

## Group 1: the independent testing environment

ChatGPT's browser can't create a WebGL context, so the main app couldn't start there. Now:

- **How 3D gets turned off.** `src/graphics.ts` probes for WebGL once and notes what the browser reports. 3D can also be turned off on purpose: `?graphics=2d`, a device setting, or the review build's flag. "Try 3D" turns it back on.
- **The 2D stand-ins.** Every 3D view goes through `Viewport3D`. Without WebGL, or when a 3D view fails, it shows a 2D drawing in its place, plus a note giving the reason and the browser's details (folded away).
  - The design stage shows the plan or the wall's elevation, from the drawing code, with the cabinets listed to pick. Shift-click adds to a group, so every selection panel works as in 3D.
  - Furniture shows the piece's front and side, with its parts listed to pick.
  - Present mode shows the drawings.
  - 3D-only actions are hidden or explain why: cover, saved views, renders, and publishing the 3D model.
- **Resilience.** A failure is caught at the view, so it never stops unrelated work.
- **The review package** has two copies of the app: normal 3D, and 2D with the flag set.
- **Tests.** `check:browser-2d` runs Chromium with its 3D APIs disabled through every tab, editing, grouping, furniture and Present mode.

## Group 2: the review's findings

All eight were reproduced first, then fixed. Root causes and fixes are in the matrix.

- **Sample mistakes, plus a missing check (P5-02, P5-08).**
  - The bench was built from the table template. The sample is fixed, and a bench- or stool-typed piece now counts as a bench.
  - The walnut alternative kept paint-grade doors. The sample is fixed, and a new design check flags it, because the finish alone never changes the material.
- **App defects (P5-01, 03, 04, 05, 06, 07).**
  - Cabinetry wording in furniture proposals.
  - Contradictory next steps on the client's page.
  - The timeline's "to be scheduled" on done steps.
  - The drawings card ignoring approvals.
  - Highlights cut at a parenthesis.
  - Cabinetry care text on furniture jobs.

## Groups 3–5: furniture

- **Engineering for beds and case pieces**, in the same terms as tables, from the same parts as the 3D, drawings and estimate:
  - **Beds:** knock-down rail fittings (three kinds), glued end rails, floating panels, slats on ledgers or a deck on cleats, a center support, feet, drawers, and mattress and slat checks.
  - **Cases:** five case joinery choices and three drawer choices; web frames glued at the front only; a shiplapped solid back; the top on figure-8s; frame-and-panel doors with floating panels.
  - **For both:** hardware schedules, wood movement notes and cross-grain warnings.
  - Freestanding pieces are engineered to move, not built like built-ins.
- **More joinery.** Pocket screws for table bases, with an honest check.
- **Repeats and mirroring for added components.** Every copy is a real part everywhere.
- **The exploded view** now draws sabre, custom and arched parts as their shapes. This was a Phase 5 limitation.
- **Engineering sets for beds and cases**: overall, exploded, numbered components and drawings, joinery, hardware, movement, assembly and disassembly, checks, labor.
- **DXF outlines** are numbered, sized and grain-marked, and say they're geometry only, not verified for any machine.
- **Pricing.** Engineering hours stay beside the shop's standards; the price uses the standards, and nothing lowers it automatically.

## Group 6: rendering, reviewed against Phase 5

What Phase 5 delivered stands: physically based materials and finishes, the light presets including golden hour, composed shots, the same views across alternatives, AI pictures labelled and paired with model renders, presets sized to the device, and batch stopping. Still missing or partial (details in the matrix):
- veneer as distinct from solid;
- per-component grain direction;
- interior furniture lighting;
- furniture hardware in renders;
- room-photo alignment and perspective matching (a design question for the owner);
- cancelling the one picture in progress;
- GPU and memory behavior on real hardware.

No rendering changes were made in Phase 6 beyond resilience, because the remaining items need either hardware testing or owner decisions.

## Group 7: presentations

- A "Print or save as PDF" button prints the same checked package through the browser's print window.
- The print layout now puts the cover on its own page and starts each design on a new page, without splitting pictures or tables.
- The review package includes representative packages as HTML and PDF.

## Group 8: portal

- Phase 6 made the client's instructions coherent (P5-03, P5-05) and the timeline honest (P5-04).
- It re-verified every Phase 5 safeguard.
- Gaps: side-by-side comparison pictures on the portal, client-side installation scheduling, and a tablet-specific check. These are listed as partial.

## Group 9: drawing templates

- **What a template holds:** paper (letter or tabloid), the customer set's optional sheets, the title block's company lines and logo, standard notes, installation notes, and a furniture disclaimer.
- **Where they live:** in the shop library, with one default.
- **How they apply:** they write onto the job's settings, so revisions, dimension edits and QA are unchanged. A test confirms elevations come out identical.
- **Not yet:** default scales and dimensioning styles, and sheet inclusion for the shop set.

## Group 10: usability review (findings and proposals)

The application was reviewed as a whole. Only small changes were made, because a wider reorganization needs the owner's approval. These are the findings and proposals.

1. **Navigation.** Thirteen top-level tabs mix project work with business work: Design, Sheet cutlist, Solid wood, Quote, Drawings, Rendering, Part builder and Furniture builder, beside Dashboard, Clients, Job & clock, Money and Business.
   - *Proposal (needs approval):* group them in two rows, "This project" and "The business". This changes no screens.
2. **Furniture lives in two places.** It sits in the Furniture builder and in each job's furniture list.
   - *Proposal:* an "Add to this job" path straight from the builder (it exists, but is easy to miss), with the job's pieces listed first.
3. **Repeated inputs.** Client details are typed in Clients and partly again in proposals.
   - *Proposal:* prefill everywhere from Clients, which is already mostly done. Remove the remaining duplicate fields.
4. **Settings are spread out.** Shop standards, pricing, drawings and the portal each have their own settings.
   - *Proposal:* one "Shop settings" page linking to each section. This is navigation only.
5. **Save status.** "On this device" and "Saved to Dropbox" show in the header, which is good.
   - *Proposal:* show the time of the last save on hover.
6. **Consultations on a tablet.** Present mode works. The 2D stand-in helps on tablets without a good GPU.
   - *Proposal:* a "Consultation" layout with larger touch targets on the Clients and Quote tabs. This needs a tablet session with the owner.
7. **Error handling.** Errors are said in plain words throughout. The portal and connector errors were reviewed in earlier phases.

## Group 11: benchmarks

- Ten fictional projects are in `review-build/benchmarks`: the project file, readable inputs, the app's outputs (CSV and JSON), and drawings.
- **Not tested against itself.** Nothing is pre-computed as an expected answer; the outputs are what the app produces, for independent checking.
- **Pricing.** The pricing is the app's configured standards, labelled as benchmark assumptions.

## Groups 12–13: testing, reliability

- **Automated:** every suite was re-run; see `review-build/test-results.md`.
- **New suites and checks:**
  - `check:phase6` (54);
  - `check:browser-2d` (15);
  - `check:browser-present`, now with print and PDF (25);
  - `review:check`, now with the 2D copy (15).
- **Manually exercised:**
  - screenshots of the 2D design view;
  - the exploded sabre table;
  - review package pages.
- **Needs physical hardware or the owner:**
  - rendering speed, GPU memory and render cancellation on the MacBook Air;
  - tablet layout for consultations;
  - the native iPhone app (built separately on the Mac);
  - real QuickBooks, Dropbox and email behavior;
  - printing on the owner's printer at 100%.
- **Workflows A–D** are covered in pieces across the suites, not yet as single continuous runs. The matrix marks them partial.
- **Reliability and security:** no changes to saving, sync, the portal's isolation or financial safeguards beyond what's described. New fields are optional, so existing files load. Drawing templates are in the shop backup.

## Decisions

- **2D, not a fake 3D.** The 2D stand-ins reuse the drawing code, which is already exact, rather than adding a canvas renderer. Selection uses lists, because the drawings aren't interactive.
- **Engineering doesn't set prices.** For beds and cases, engineering hours are shown, never used for the price. This preserves the selling-price standards.
- **Templates write onto the job.** Each job keeps exactly what it was drawn with, even if the template changes later.

## What needs the owner

1. Review the package with ChatGPT and send the findings.
2. Decide on the usability proposals (Group 10).
3. Decide the room-photo approach (Group 6).
4. Test rendering, and the 2D mode, on the MacBook Air and a tablet.
5. When satisfied, approve merging `phase-6`, deploying the portal (the P5-03, 04, 05 and 07 fixes are portal changes), and publishing the app.
