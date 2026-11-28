# Phase 5: design, presentation and furniture engineering

Branch `phase-5`, from `496e02f` (main with the clock move's backup and check, published at version 315).
Only synthetic data and fictional customers were used. Nothing was deployed, published, sent to a client or written to QuickBooks. The iPhone work stays on the `ios` branch, and nothing here touches `ios/`.

## Commits

| Commit | Group | What |
|---|---|---|
| 1c7252f | — | Instructions for connecting the read-only financial connector to Claude and ChatGPT (`docs/finance-connector.md`) |
| 2d9a36a | 1 | Rendering: physically based photo materials, presets sized to the device, golden hour, every alternative from the same views, composed shots, and AI pictures labelled |
| 3a9a892 | 2, 7 | Customer presentation: pick what to show, compare alternatives side by side, prices and upgrades, a downloadable package. Presentations go into the sales record |
| 30bd579 | 4, 5, 6 | Furniture: shaped and custom legs, arched rails, joinery engineering, engineering drawing sets, CNC outlines |
| 5aa4e4c | 3 | The client's page as a showroom: formal drawing approvals, selections, outstanding actions, a timeline, care and warranty, and the designs priced |
| b23eb80 | — | Steadier browser checks (below) |
| c9bd8bf | review | Selections tied to the options shown; changes to a signed job only by signed change order; choices in the proposal signed; release needs the client's approval of this revision |
| d4753ee | review | Presentation privacy: alternatives cleared for the client, the words checked, pictures embedded without metadata, AI beside its model rendering, no terms of its own |

## Tests (all passing)

| Suite | Result |
|---|---|
| `npm test` (model) | passed |
| `check:audit` | 100 |
| `check:failures` | 22 |
| `check:design` | 72 |
| `check:drawings` | 43 |
| `check:phase4` | 93 |
| `check:business` | 97 |
| `check:clock` | 92 |
| `check:phase5` (render looks, presets, composition, AI provenance, presentation data and privacy, the text check over generated documents, proposal pictures, package, sales effect, choices priced into the proposal and back from the page, legs, arches, joinery, components, outlines, estimating from joinery) | 76 (new) |
| `check:portal5` (showroom on the worker: approvals, versioned selections, stale and cross-job refusals, change orders for choices and their reconciliation, choices before signing, history, release safeguard, a 390 px phone check in Chromium) | 45 (new) |
| `check:browser` | 16 |
| `check:browser-design` | 15 |
| `check:kiosk` | 18 |
| `check:browser-clock` | 13 |
| `check:browser-present` (cleared and internal alternatives, internal wording caught, the package read back: embedded pictures, no metadata, no online dependencies, AI pairing, sections; opened offline, at 390 px and printed to PDF; Present mode) | 24 (new) |
| `rehearsal` | passed |

**Two existing browser checks were flaky** on this machine and have been fixed. Both failed on main too.
- `check:browser-clock` had three problems:
  - After 19:00 the clock card also offers "Clock out at that time", and the test's button match picked it up. The test now matches the exact text.
  - The test chose an activity before the portal's state had arrived. It now waits for the portal's card.
  - Cabinet Studio read "the clock has moved" from this browser only after connecting. It now reads it first, so the move card can't flash after a reload. This is the one change to the app.
- `check:browser-design` wrote a long note into the saved project, but the app's autosave could overwrite it first. The test now writes until it holds.

Both passed in repeated runs afterwards (5 of 5 and 10 of 11; the one miss came before the last fix). `tsc -p .` and `check:portal` are clean.

## Group 1: rendering

- **Materials.** The photo and clean renders now use physically based materials, swapped in by part role (`src/three/photoMaterials.ts`) and restored after every render, so the live view is unchanged.
  - Paint follows its sheen, from flat to high gloss.
  - Stain uses the new topcoat setting (matte, satin or gloss).
  - Wood grain varies door to door.
  - Metals are modelled by finish: nickel, polished nickel, chrome, stainless, black, brass, satin, polished or unlacquered brass, bronze and copper.
  - Glass is transmissive.
- **Lighting.** Day, evening and golden hour each set a color temperature and sky.
- **Presets.** Preview, presentation and print. The render size is limited by the device's memory. Stopping a batch keeps the pictures finished so far and stops before the next one (a picture already in progress completes).
- **Cameras.** The camera presets (whole room, elevation, island, detail and corner) frame the cabinetry the camera can actually see, from its heading.
- **Alternatives.** "Every alternative" renders each alternative from the same saved views, then switches back, so the pictures pair one-to-one.
- **AI imagery.** Each picture records its source: the model, or AI.
  - AI pictures are tagged in the app and labelled "AI-enhanced visualization" wherever they're shown: in the app, in the package, and with a caption on the portal.
  - Every label carries the disclaimer that the picture may differ from the engineered design.
  - An AI picture is only offered to a client alongside a model render. It never replaces the model's geometry, drawings or the approved construction; nothing reads geometry back from an image.

## Groups 2 and 7: presentation and the sales record

- **The presentation plan** (Rendering → Present to the client) sets what the client sees: which alternatives, pictures, options and sections, plus notes.
  - **Present** shows it full screen: pictures, side by side, and prices.
  - **Download** writes one self-contained HTML package, with elevations drawn from the model.
- **Comparisons** cover finish, doors, hardware, tops and lighting. Pictures pair by saved view, so the same camera is shown for each alternative.
- **Pricing.** Each alternative is priced from its own quote; options and upgrades are shown as additions.
- **Privacy.** Only the customer-facing selling price leaves the app. A guard in `presentationData` fails if a cost, margin, labor hour or manufacturing field appears, and the tests check the package for these.
- **The sales record.** Each presentation (in person, by package or on the portal) is logged with the alternatives, options, pictures, AI pictures and 3D shown. The Business tab gains "What presenting does": close rate and value by whether alternatives, options or 3D were shown, and by whether the client viewed the page.

## Group 3: the client's page as a showroom

The portal gains two client actions, `/p/<token>/approve` and `/p/<token>/select`, and two shop tools, `publish_selections` and `update_project_info`.

- **Formal approval of a drawing set.** The client ticks an explicit agreement and gives their name. The approval records:
  - the drawing-set version;
  - the design alternative (id and name) and its revision fingerprint, sent by Cabinet Studio with the drawings;
  - the name, time, IP address and browser.

  An approval is recorded only for the version on the page; a stale page is refused, saying why. Each version is recorded once. A new drawing version needs its own approval, and earlier approvals stay on record.
- **The signature** now keeps the design (alternative and fingerprint) that the proposal priced.
- **Selections.** Each choice shows its options, what each does to the price, a deadline (marked when late) and what it holds up.
  - Before signing, a choice is recorded and the proposal is what gets signed.
  - On a signed job, a choice that changes the price is marked **waiting for a change order**: the shop is notified, and the Portal panel says to publish a change order. The signed contract never changes on its own.
  - Choices come back into the job's decisions in Cabinet Studio.
  - Sending the choices again keeps what was already chosen, as long as that option still exists.
- **Outstanding actions** list what the client still has to do: sign, pay, approve drawings, make choices, with deadlines.
- **The timeline** combines what happened (sent, signed, paid, approved, chosen) with the shop's planned milestones.
- **Care and warranty** appear once the client has signed. The starting text defers to the signed terms; the owner edits it before sending.
- **The designs priced** are shown with their totals and highlights, with the proposed one marked.
- **Galleries, 3D, drawing review and communication history** were already on the page from Phase 4 and stay as they were.
- **Records survive a new proposal version:** approvals, choices, the project info and the drawing design reference carry over.
- **Isolation.** These checks are in `check:portal5`:
  - one client's link can't approve or choose on another job;
  - another job's page shows none of this job's details;
  - an unknown link returns 404;
  - care and warranty don't show before signing.
- **Mobile.** At 390 px the page doesn't scroll sideways and the choice controls are large enough to tap.

## Groups 4–6: furniture

- **Legs:** straight, tapered on two or four faces, turned, sabre, and custom (any profile drawn in the Part Builder).
- **Rails:** arched aprons and stretchers. The model, drawings and estimate all follow the shape.
- **Joinery:** mortise and tenon, dowels, or pocket screws for the base. Buttons, figure-8 fasteners or slotted cleats attach the top, with the expected seasonal movement for the top's width and species.
- **Engineering** (`src/model/joinery.ts`) lists each component with its rough, finished and nominal sizes and board feet, plus the joints, fasteners, movement allowances, checks and estimated minutes.
  - The checks are proportion rules of thumb, such as a tenon a third of the stock, a minimum shoulder and enough glue area.
  - It carries the note: **"These are proportion and fit checks, not an engineering rating."** Structural adequacy is never claimed from geometry.
- **The engineering drawing set** contains an exploded view, component drawings with dimensions, joinery details and a cut list. CNC outlines download as a DXF.
- **Estimating.** The price uses the existing per-piece standards unless the owner sets a piece to price from its joinery breakdown. **Selling-price standards are unchanged.** A faster method doesn't lower the price on its own, and the engineering panel and drawing set show both figures so the owner decides.

## Pre-deployment review: findings and what was done

### Customer selections and approvals

| Finding | Resolution |
|---|---|
| Selections tied to the exact options, descriptions and prices shown | Each selection carries a version stamp of its title and options (labels, prices, notes), and the client's form sends it back. Each choice keeps the option exactly as shown: label, price, version. |
| Stale submissions rejected | A choice made against another version is refused, and the page says why next to that choice. A submission with no version is refused too. |
| Historical selections and approved values kept | Every earlier choice and every earlier value in force goes into the selection's history and is never removed. If the shop later changes an option's price, the approved value keeps its price. Selections taken off the page keep their choices in a retired list. |
| A changed selection after a change order can't silently change the signed scope or price | On a signed job, changing what's in force (in the agreement, approved by a change order, or confirmed) waits for a change order, even at no change in price. The signed value stays in force, and the page says so. |
| Pre-contract selections in the right proposal revision | Cabinet Studio prices the choices made by then into the proposal: a line each, the total, and the deposit's share. It lists them in the agreement and sends which options the price includes. If a choice was made since, or isn't in the proposal, signing is refused and the owner is told to republish. At signing, the included choices become part of the agreement. |
| Approved selections reconciled with signed change orders | Change orders name the choices they settle. A change order for a choice the client didn't make is refused. One for a choice the client has changed since can't be signed. Signing puts its choices in force. The reconciliation flags waiting choices with no change order (or one declined or taken back), and change orders whose amount isn't the price change of their choices. The owner's panel shows this and can make the change order. A choice already in a signed change order isn't priced again if the agreement is ever replaced. |
| Drawing approvals feed the production release | Once drawings are on the client's page, release to production waits for an approval of drawings made from this exact revision. That's on the page, or on paper or in person as the owner records it, tied to the revision. An approval of an earlier revision doesn't count. The release record notes which approval it was released on. The portal accepts an approval only for the version on the page. |

### Presentation and portal privacy

| Finding | Resolution |
|---|---|
| Only alternatives authorized for the client | Alternatives are internal until cleared ("Design alternatives cleared for the client"). The presentation, the package, Present mode (its 3D design switcher too), and the portal's "designs we priced" use cleared ones only. A plan naming an internal one still doesn't show it. Publishing a proposal clears the alternative it prices. The proposal's pictures are only of that design. |
| Customer exports free of internal information, inspected as text | `customerSafe.ts` reads the document as it'll be read: words, attributes, HTML comments, embedded SVG, and escaped HTML inside the page. It looks for costs and margins, labor rates, standards and hours, manufacturing detail, suppliers, and admin details (connector addresses, keys, account ids, storage paths). The package, the proposal, the drawings for review and the showroom content are checked before they go, and the owner sees what was found. The tests run it over the generated agreement, the customer drawing set, the client's page and the package. |
| Image metadata | Every picture in the package is re-drawn before embedding, so no EXIF, XMP or PNG text survives. The test plants a comment in a picture and checks it's gone. |
| AI pictures labelled and beside their model rendering | An AI picture goes out only next to the model rendering it was made from, which is added if it wasn't picked; one with no model rendering stays out. It's labelled in the caption and watermarked on the picture. Comparisons use model renderings only. |

### Presentation packages

| Finding | Resolution |
|---|---|
| Works offline; comparison and lighting pictures embedded | Only embedded pictures are written; one that couldn't be embedded is left out. A package with any online reference is refused. The test opens it with the network cut and checks every picture shows. |
| Selections of alternatives, options and sections followed | Tested by downloading with prices off and one design: no prices and no side-by-side. |
| Desktop, mobile and print | Print styles (page margins, no breaks inside pictures or tables) and phone styles were added. The test checks 390 px (no sideways scroll) and prints to PDF. |
| No conflicting pricing or validity terms | The package's "good for 30 days" is gone. It now says the proposal and its terms govern, and the test checks that no validity wording appears. |

## Decisions

- **AI pictures** stay images: labelled, held back unless a model render is shown too, and never fed back into the design. The model renders remain the authority.
- **Formal approvals** are separate from comments. They are tied to a version and fingerprint so a later revision can't inherit an earlier approval.
- **Selections** never change a signed price directly; the change-order process already in the portal does that.
- **Presentation privacy** is enforced in code, not only by what the template shows.
- **Branches.** The phase-5 branch never touches `ios/`. iPhone work continues on `ios` under `ios/HANDOFF.md`.

## Limitations

- In the exploded view, shaped legs (sabre, custom) are drawn as their bounding boxes; the component drawings show the true profile.
- Joinery engineering covers table-type pieces (legs, aprons, stretchers, top). Beds and case pieces use the existing estimating.
- The rendering upgrade was checked in software rendering (SwiftShader, about 220 s for a golden-hour render). Real-GPU speed on the owner's machines is untested.
- The presentation-effect report needs real presentations to mean anything; it starts empty.
- Website and analytics sources are not connected, so sales tracking covers what Cabinet Studio and the portal record.
- The iPhone app has not been compiled yet; that happens on the Mac (see `ios/HANDOFF.md`). Push notifications are untested.
- The text check is pattern-based. It can miss internal wording it has no pattern for, and it can flag ordinary wording, so the owner confirms. The tests cover the documents Cabinet Studio generates.
- **A change in behavior:** on a job with several alternatives, none is shown to a client until the owner clears it, or until a proposal for it is published. Jobs that already have alternatives need them cleared once.
- A change order with no price still has to be published for a no-cost change to a signed choice; the portal takes lines at $0.

### Kept for later (from the original audit, not started)

- Furniture engineering for beds and case pieces
- Custom drawing templates
- Production tracking
- Performance testing on the owner's own hardware

## Deployment and review build

### Deployed (2026-11-28)

- **Merged** `phase-5` into `main` (4037a47).
- **Portal deployed** from main, with the approval and selection routes and the new tools; storage, secrets and settings kept.
- **SHOP_KEY converted to a Cloudflare Secret** with the same value. The value was read from Cloudflare and written back inside one process, never printed or saved. Every other binding (the clock's Durable Object, the KV store, the QuickBooks secrets) is unchanged.
- **Cabinet Studio published** as artifact version 316. The CJC Portal connector list now has 45 tools, including `publish_selections` and `update_project_info`.

**Checked after the deploy and again after the key change**, without opening any client's main page (which would count as a visit) and without sending anything:
- The connector answered: list_jobs, job_status, clock_state. Its address comes from the key, so this shows the key's value is unchanged.
- QuickBooks is connected to the same company, and Dropbox to the same account.
- All seven jobs are as before, with the same views, signatures, invoices, change orders and comments.
- Agreements open on all four jobs with proposals, and the drawings pages open on the three that have drawings; an unknown link returns 404.
- The kiosk page and the financial connector's page load.

**What clients see that's new:** on the three signed jobs with drawings, the drawings page now asks for a formal approval, and their page lists it under "What's next". Nothing was sent to them.

**What changes for the owner:** on those jobs, release to production now waits for the client's approval of the current revision. It can be recorded "on paper" or "in person" in the Release panel.

### Review build

`npm run build:preview && npm run review:build` writes `review-build/`: the standalone app with fictional samples and a simulated portal, a standalone customer portal demo, a README, and a zip of all three. `npm run review:check` opens both in Chromium with the network cut and walks the main paths: 13 checks, all passing.
