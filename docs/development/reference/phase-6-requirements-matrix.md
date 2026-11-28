# Phase 6: requirement completion matrix

Each Phase 5 and Phase 6 requirement, and the open items from the original audit, with where it stands.

**Statuses:**
- **Implemented**: built and covered by automated tests. It is still awaiting independent verification; nothing here has been independently accepted yet.
- **Partial**: some of the requirement is built; what's missing is stated.
- **Not implemented**.
- **Deferred**: intentionally left for later, with the reason.

Passing automated tests doesn't, by itself, establish acceptance.

**Columns:**
- **Before**: the status at version 316.
- **Phase 6**: what changed.
- **Tests**: the automated coverage.
- **Owner**: what the owner needs to do.

Commits are on branch `phase-6`. Suites: `check:phase6` (54), `check:browser-2d` (15), `check:browser-present` (25), `check:portal5` (45), `check:phase5` (76), `review:check` (15), plus the earlier suites.

## Group 1: independent testing environment (WebGL-free review mode)

| Requirement | Before | Phase 6 | Now | Files | Tests | Limitations / owner |
|---|---|---|---|---|---|---|
| Optional 2D review mode, clearly identified (flag) | None | `?graphics=2d`, a device setting, or the review build's `__CS_GRAPHICS__`; a note says 3D is off and why | Implemented | src/graphics.ts | check:browser-2d | — |
| Bypass WebGL; 3D views replaced by existing 2D drawings | None | Viewport3D shows the plan or wall elevation (design stage), furniture front and side, the Part Builder outline, and the drawings in Present mode | Implemented | src/ui/Viewport.tsx, App.tsx, Present.tsx, FurnitureBuilder.tsx, PartBuilder.tsx | check:browser-2d | 3D-only actions (photo renders, cover, saved views, publishing the 3D model) are hidden or say why |
| Production 3D unaffected | — | The wrapper only steps in without WebGL | Implemented | — | All browser suites run with 3D | — |
| Resilience: a graphics failure doesn't block unrelated functions | A failed context could stop the page | Error boundary on every 3D view; a failure switches the session to 2D | Implemented | src/ui/Viewport.tsx | check:browser-2d (Chromium with 3D APIs disabled) | A context lost long after start is caught only if React rethrows |
| Diagnostics when rendering is unavailable | None | The browser's report: WebGL version, renderer, max texture, the error, software-rendering note | Implemented | src/graphics.ts | check:browser-2d | — |
| Project creation and editing; rooms; cabinets | — | Cabinets picked from a list in 2D; panels edit as in 3D | Implemented | Viewport.tsx | Width edited from the list | Awaiting independent verification |
| Group editing, match properties, align and distribute | — | Shift-click builds a group; the existing group panel does the rest | Partial | — | Group made in 2D | Match, align and distribute in 2D not individually tested |
| Dimension locks, reusable assemblies, multiple rooms, alternatives | — | Unchanged panels; every tab opens in 2D | Implemented | — | Every tab, no script errors | Awaiting independent verification |
| Materials, solid wood, cut lists, hardware, estimating, proposals | — | No WebGL needed | Implemented | — | Every tab | — |
| Customer, shop and installation drawings | — | No WebGL needed | Implemented | — | Every tab; benchmark drawings | — |
| Part Builder, Furniture Builder, furniture engineering | — | Outline view; the piece in 2D with its parts listed to pick | Implemented | FurnitureBuilder.tsx | Part picked from the list in 2D | Part Builder's 3D views show a note |
| Customer presentations, portal workflows | — | Present mode in 2D; the package and portal need no WebGL | Implemented | — | check:browser-2d, review:check (2D copy) | — |
| Business, job costing, scheduling, Shop Clock, backup and recovery | — | No WebGL needed | Implemented | — | Every tab; review:check | Awaiting independent verification |

## Group 2: independent review findings on version 316

| ID | Finding | Root cause | Fix | Now | Files | Tests |
|---|---|---|---|---|---|---|
| P5-01 | Furniture proposal with cabinetry specifications | The specifications always assumed cabinetry | Cabinetry items only when there's cabinetry; furniture's own wood, finish and joinery; mixed jobs labelled; approval note per kind | Implemented | src/model/proposal.ts, client.ts | check:phase6 |
| P5-02 | Bench described as a dining table | The sample built the bench from the table template; `type: 'bench'` didn't count | Sample corrected; bench or stool type counts as a bench; every gallery type checked | Implemented | furniture.ts, scripts/review/samples.ts | check:phase6 |
| P5-03 | "Sign" and "wait for the updated proposal" at once | Both actions listed independently | One next step; no signing form while the proposal is being updated | Implemented | portal/src/showroom.ts, pages.ts | check:phase6 |
| P5-04 | Completed milestones shown "to be scheduled" | Done milestones without dates fell to "to be scheduled" | Done (dated or not), planned, not scheduled, each said and ordered | Implemented | showroom.ts | check:phase6 |
| P5-05 | Approved drawings described as ready for review | The card ignored the approval record | One drawings state used everywhere; a revision replacing an approved set says so and needs approval | Implemented | showroom.ts, pages.ts | check:phase6 |
| P5-06 | Summaries cut mid-phrase | Highlights cut at the first " (" | The aside is removed and the words after it kept (`withoutAsides`) | Implemented | presentation.ts, PortalShowroom.tsx | check:phase6 |
| P5-07 | Furniture care in cabinetry terms | One care text | Care text and heading for furniture, cabinetry or both | Implemented | showroomText.ts, worker | check:phase6 |
| P5-08 | Walnut alternative with paint-grade maple doors | The sample changed the finish but not the door material, and nothing flagged it | Sample corrected; a design check flags finish and material disagreement (the finish never silently changes the material) | Implemented (check) / Partial (cross-checks) | validate.ts | check:phase6; the proposal and design checks agree; no automated cross-check of every output (render, cut list, order) yet |

## Group 3: furniture design and reusable components

| Requirement | Before | Phase 6 | Now | Notes / limitations |
|---|---|---|---|---|
| Dining, kitchen, coffee, side and console tables, desks, benches, stools | Implemented | Descriptions verified per type | Implemented | — |
| Beds, nightstands, dressers, chests, sideboards and buffets, media cabinets | Implemented (design and estimate) | Engineering added (G4) | Implemented | — |
| Other freestanding case furniture | Case types above | — | Partial | New case types need adding to the gallery |
| Straight, tapered (2 and 4 sides), turned, sabre, custom-shaped legs | Implemented (P5) | Exploded view now true to shape | Implemented | — |
| Curved legs | Sabre; custom from Part Builder | — | Partial | No general curved-leg generator beyond sabre and custom outlines |
| Pedestal, trestle, purchased metal bases | Implemented | — | Implemented | — |
| Custom, curved and arched aprons; stretchers | Implemented (P5) | — | Implemented | — |
| Rails, panels | Case and bed parts | Engineering for them | Implemented | — |
| Decorative profiles | Edge profiles on tops and parts | — | Implemented | — |
| Tops, shelves, doors, drawers | Implemented | Engineering for doors and drawers | Implemented | — |
| Decorative and furniture-specific mechanical hardware | Partial | Full hardware schedules (rail fittings, figure-8s, slides, hinges, pins, glides, anti-tip) | Implemented | Brands and models not chosen |
| Component-level editing: dimensions, profiles, orientation, placement | Implemented (piece edits) | Repeats and mirroring | Implemented | — |
| Component-level editing: material per component | — | — | Not implemented | A piece has one species and grade |
| Save reusable components and assemblies to the shop library | Furniture designs and Part Builder parts in the library | — | Partial | A single added component can't yet be saved apart from its design |
| Part Builder parts in furniture assemblies | Implemented (P5: custom legs, added parts) | Repeats and mirroring for any added part | Implemented | — |
| Parametric dimensions | Part size scales to the leg | — | Partial | No general parameters on Part Builder parts |
| Placement and orientation; mirroring; repeated components | Placement, quarter turn | Repeat (count and step) and mirror (x or z) | Implemented | — |
| Custom outlines; profiles; shaped components | Implemented | — | Implemented | — |
| Grain orientation | Text in engineering | DXF grain line | Partial | Not settable per part |
| Rough and finished dimensions | Tables | Beds and cases; added parts included | Implemented | — |
| Connections to adjacent components; joinery definitions for custom parts | — | — | Not implemented | Joinery is defined by piece type, not per custom part |
| One definition drives geometry, rendering, materials, drawings, estimate and outlines | Partial | Bed and case engineering use the same parts; added parts counted in all of them | Implemented (parts) / Partial (estimate) | Engineering hours stand beside the standards; the price uses the standards |

## Group 4: furniture engineering

| Requirement | Before | Phase 6 | Now | Files | Tests |
|---|---|---|---|---|---|
| Mortise and tenon; loose tenon (Domino); dowels | Tables | Beds, cases | Implemented | joinery.ts, pieceEngineering.ts | check:phase6 |
| Dados, rabbets | — | Case joinery, back rabbet | Implemented | pieceEngineering.ts | check:phase6 |
| Pocket screws | — | Tables (with a check) and cases (warned on solid wood) | Implemented | joinery.ts, pieceEngineering.ts | check:phase6 |
| Mechanical fasteners | Table bolts | Bed bolts, hooks and brackets; hanger bolts; figure-8s | Implemented | — | check:phase6 |
| Floating panels; frame and panel | Panel gap function | Bed panels, case doors | Implemented | — | check:phase6 |
| Tabletop attachment | Implemented | — | Implemented | — | check:phase5 |
| Bed rail connections | — | Three methods | Implemented | — | check:phase6 |
| Case furniture construction | — | Case, web frames, back, top, base, drawers, doors | Implemented | — | check:phase6 |
| Joinery determines finished dimensions, tenon, mortise and loose-tenon sizes, dowel quantities, clearances, hardware, labor, assembly | Tables | Beds and cases | Implemented | — | check:phase6 |
| Extra stock for joinery; machining locations; dowel placement | Rough allowances; table leg mortise pockets in the DXF | — | Partial | — | Bed and case machining locations aren't in the outlines; dowel spacing only for tables |
| Beds: headboard, footboard, side rails, mattress clearance, slats, center support, platform, rail hardware, joinery, disassembly, takeoffs, hardware schedule, drawings | Design and estimate only | Engineering and engineering set | Implemented | pieceEngineering.ts, pieceEngineeringDoc.ts | check:phase6 |
| Cases: solid and veneer, frame and panel, joinery, drawers, doors, backs, dust frames, shelves, bases, feet, hardware, movement | Design and estimate only | Engineering and engineering set | Implemented | — | check:phase6 |
| Freestanding built differently from built-ins | — | Separate engineering, built to move | Implemented | — | — |
| Solid wood: rough thickness, width, length, waste, grain, BF, yield, movement, floating panels, cross-grain warnings | Tables | Beds and cases; movement notes for sides, tops, panels, backs | Implemented | — | check:phase6 |
| Checks distinguish geometry from structural adequacy | Implemented | The same note on every set | Implemented | — | check:phase6 |

## Group 5: furniture drawings, estimating and manufacturing output

| Requirement | Before | Phase 6 | Now | Notes |
|---|---|---|---|---|
| Overall dimensions; front and side elevations | Tables (plan, side, end, section) | Beds and cases: front and side | Implemented | — |
| Plan views and sections for beds and cases | — | — | Partial | Tables only |
| Component drawings, identification, rough and finished stock, material and solid wood schedules, hardware schedule, assembly notes | Tables | Beds and cases, numbered P1…, matching the DXF | Implemented | — |
| Joinery and enlarged construction details | Tables (three details) | Beds and cases: joinery table | Partial | Enlarged diagrams for bed and case joints not drawn |
| Exploded assembly drawings | Shaped legs drawn as boxes | Shaped parts drawn as their extruded shapes | Implemented | Checked by test and by eye |
| Estimating: materials, solid wood, milling, purchased parts, hardware, joinery, machining, assembly, sanding, finishing, delivery, installation | Standards-based estimates; table option to price from joinery | Engineering hours shown beside the standards for beds and cases | Partial | Beds and cases can't be priced from their engineering; deliberately, so prices stay on the standards |
| Cost apart from selling price; standards preserved; no automatic reductions | Implemented | Kept | Implemented | — |
| DXF outlines with identification, dimensions, orientation | Tables, unlabelled | IDs, sizes, grain line, a "not verified for any machine" note; beds and cases added | Implemented | — |
| No post-processor; no compatibility claim | — | Stated in the DXF | Deferred | Waits on the CNC being chosen |

## Group 6: rendering and visualization

| Requirement | Status | Notes |
|---|---|---|
| Painted finishes, sheen, clear-coated and stained hardwood, grain variation, metals, brass, glass | Implemented (P5) | Physically based materials in photo renders |
| Veneered surfaces; component-specific grain direction; texture scaling | Partial | Veneer isn't drawn differently from solid; grain follows part orientation in the 3D, not set per component |
| Furniture hardware; decorative profiles | Partial | Pulls and profiles are modelled; furniture-specific hardware (bed fittings, slides) isn't drawn |
| Integrated cabinet lighting; daylight; artificial room lighting (cans); evening; golden hour | Implemented (P5) | — |
| Interior furniture lighting | Not implemented | — |
| Camera composition; saved views; the same views across alternatives; detail and whole-room views; walkthrough | Implemented (P5) | — |
| Room photographs: alignment, perspective matching, scale, placement in the photo | Not implemented | AI-assisted room pictures exist (labelled); manual alignment and perspective matching need design and owner input |
| AI imagery: labelled everywhere, beside model renders, never redefines geometry | Implemented (P5 and its review fixes) | — |
| Preview, presentation and print quality; high-resolution exports | Implemented (P5) | — |
| Render queue and cancellation | Partial | A batch stops between pictures; the picture in progress finishes |
| GPU and memory management, failed-render recovery, responsiveness | Partial | Size limited by device memory; renderer disposed after each picture; a failure leaves the batch; not measured on real GPUs |
| Performance on the owner's MacBook Air | Not tested | Needs the hardware; software benchmarks say nothing about it |

## Group 7: customer presentations

| Requirement | Status | Notes |
|---|---|---|
| Full screen; interactive 3D (2D without WebGL); saved views; navigation | Implemented | — |
| Design, finish, material, hardware and lighting comparisons; alternative and upgrade pricing; notes; scope; elevations; high-res images | Implemented (P5) | — |
| The owner controls alternatives, pictures, options, sections and pricing; internal alternatives never shown without clearing | Implemented (P5 review fixes) | check:browser-present |
| Standalone HTML, offline images, embedded comparisons and elevations, mobile and desktop layouts | Implemented | check:browser-present |
| PDF output; printed layout | Implemented (P6) | Through the browser's print window ("Save as PDF"); print layout reworked; tested PDF has several pages |
| Sales presentation distinct from the agreement | Implemented | Separate documents; the fine print defers to the proposal and its terms |
| Privacy: HTML, PDF content, SVG, image metadata, free text | Implemented (P5 review fixes) | Text check is pattern-based (owner confirms) |
| The right alternative and revision | Partial | Alternative names shown; the revision fingerprint isn't printed on the package |

## Group 8: customer portal

| Requirement | Status | Notes |
|---|---|---|
| Prospects: featured rendering, authorized alternatives, 3D, materials, hardware choices, upgrades, investment, proposal review and acceptance | Implemented | — |
| Prospects: design concept text; visual comparisons on the page | Partial | Alternatives are shown as priced cards, not side-by-side pictures |
| Signed: outstanding actions, approvals, selections and deadlines, timeline and progress, change orders, payments, communication, care, warranty | Implemented | — |
| Installation scheduling | Partial | Appointments show; no client-side scheduling |
| One coherent instruction per state | Implemented (P6: P5-03, P5-05) | check:phase6 |
| Safeguards: version-specific approvals, fingerprints, alternative ids, identities, timestamps, stale-page rejection, versioned selections, history, choices in the proposal, signed change orders, reconciliation, release on the approved design, isolation, internal alternatives private | Implemented (P5 review) and re-verified | check:portal5, check:phase6 |
| Mobile | Implemented | Phone width checked |
| Tablet | Partial | Not separately checked |
| No fictional documents sent to real customers | Respected | Tests run in memory; nothing deployed in Phase 6 |

## Group 9: drawing templates (audit D6)

| Requirement | Status | Notes |
|---|---|---|
| Templates for customer and installation sets | Implemented | — |
| Templates for shop sets | Partial | Paper and title block apply; no sheet inclusion for the shop set |
| Templates for furniture engineering sets | Partial | Company lines and disclaimer apply; no layout options |
| Logo; title block company lines; standard notes; installation notes; engineering disclaimer; paper (letter and tabloid) | Implemented | check:phase6 |
| Project information and drawing identification | Implemented (unchanged) | The title block's fields aren't configurable beyond the company lines |
| Revision information | Implemented (unchanged) | Job-wide revisions kept by templates |
| Sheet inclusion | Partial | Customer set's optional sheets |
| Dimensioning standards; default drawing scales | Not implemented | Views are scaled to fit as before |
| Save preferred configurations; a default | Implemented | Shop library, synced and backed up |
| Accuracy preserved; nothing clipped | Implemented | Elevations identical under a template; measured QA unchanged; letter with every option not separately measured |

## Group 10: usability and workflow

| Requirement | Status | Notes |
|---|---|---|
| Whole-application review (navigation, controls, terminology, repeated inputs, clicks, duplication, settings, errors, save status, help, the workflows) | Partial | Review findings and proposals are in the Phase 6 report. Only small changes were made (the 2D layout, the template section). A wider change needs the owner's approval |
| Tablet use for consultations | Partial | The 2D stand-in helps on tablets without good GPUs; no tablet-specific layout work |

## Group 11: engineering benchmarks

| Requirement | Status | Notes |
|---|---|---|
| Ten benchmarks: frameless; inset face frame; bookcases; mudroom; fireplace surround; stain-grade buffet; table and bench; bed; case furniture; multi-room | Implemented | review-build/benchmarks |
| Readable inputs (dimensions, thicknesses, construction, reveals, face frames, joinery, hardware, prices, labor, finishing, markup) | Implemented | inputs.md lists every setting; nested price books are in project.json |
| Outputs: quantities, finished and rough sizes, sheets, BF, cut lists, hardware, joinery, material cost, labor, manufacturing cost, selling price, drawings, validation; CSV and JSON | Implemented | — |
| No expected answers generated from the code under test | Respected | — |

## Group 12: regression and performance

| Requirement | Status | Notes |
|---|---|---|
| All suites re-run | Implemented | review-build/test-results.md |
| New tests for the listed areas | Implemented | check:phase6, check:browser-2d, check:browser-present (PDF and print), review:check |
| Workflow A (architectural millwork) | Partial | Covered in pieces (design, alternatives, estimate, presentation, proposal, approval, drawings, release safeguard) across suites; no single continuous test; purchasing not in an end-to-end run |
| Workflow B (custom furniture) | Partial | Design, components, joinery, movement, takeoff, estimate, presentation, proposal, drawings and outlines tested in pieces |
| Workflow C (smaller cabinetry) | Partial | Design, estimate, approval, labor tracking and job costing tested in pieces (Phase 4 suites) |
| Workflow D (revisions) | Partial | New approval per revision, change-order reconciliation and release on the approved revision tested; revised presentation not tied in |
| Performance: startup, loading, large projects, changes, estimating, drawings | Partial | `npm run bench` (sample, three rooms, stress); no new measurements |
| Presentation export, memory, rendering performance, cancellation and recovery | Not tested | Needs the owner's hardware |

## Group 13: data reliability, security, compatibility

| Requirement | Status | Notes |
|---|---|---|
| Backward compatibility and schema migration | Implemented (unchanged) | New fields are optional; check:browser (schema) passes |
| Dropbox version history; save conflicts; recovery snapshots; partial saves; backup and restore | Implemented (earlier phases) | Suites re-run; drawing templates included in the shop backup |
| Portal isolation; authorization; connector security; no duplicate financial transactions; revision-specific release | Implemented (earlier) and re-run | check:failures, check:portal5, check:phase6 |
| No credentials, connector addresses, customer records or financial data in review builds, repository, logs or test outputs | Respected | The review package is checked file by file for real details |
| No live QuickBooks changes; no signed agreements changed; no automatic price changes | Respected | — |

## Original audit items

| Item | Status |
|---|---|
| Furniture engineering for beds and case pieces | Implemented (Phase 6) |
| Custom drawing templates (D6) | Partial (Phase 6): see Group 9 |
| Production tracking | Deferred: out of Phase 6 (new production modules) |
| Performance testing | Partial: software benchmarks; hardware testing needs the owner |
