# Incremental implementation plan (sprint/ui-workspace)

The plan starts after the owner reviews the layout (`PROPOSED-WORKSPACE.md`, decisions D1–D5). Each increment is one or a few coherent commits on this branch. Each leaves the app fully working, with every existing function reachable.

## Guarantees in every increment

- **Project files:** no schema change in W0–W6. Old project files open and save unchanged. Layout preferences live in `localStorage` (`cabinet-studio.workspace.v1`), never in the project.
- **Engineering and outputs:**
  - no change to engineering, pricing, cut lists, shop drawings, production or the presentation contract;
  - the selling estimates of the ten benchmarks stay identical (`npm run bench`, `verify-costs.py`);
  - drawings are byte-compared (`check:drawings`).
- **Records and connectors:** customer records, Dropbox, the portal and the QuickBooks connector are untouched. No live data in tests; the sample kitchen and synthetic fixtures only.
- **Function inventory:** a checked list of every action, field and tab in today's app (built in W0 from the UI tree). Each increment must show every inventory item still reachable, with its new path. This is the guard against "hiding" or losing functions.

## Increments

| # | Scope | Main files | Targeted checks |
|---|---|---|---|
| **W0** | **Foundations, no visual change:** the function inventory; a workspace-preferences store (versioned, tolerant of bad or old values, reset); an **action registry** (`src/ui/actions.ts`: id, label, icon, key, enabled, run, contexts) with the existing actions moved into it; a new `check:layout` script | new `src/ui/actions.ts`, `src/ui/workspacePrefs.ts`, `scripts/check-layout.ts` | unit tests for prefs parsing and the registry; `check:layout` baseline numbers recorded (today's values in `UI-AUDIT.md`) |
| **W1** | **Shell:** the rail (Home, Clients, Project, Shop, Business, Settings); a one-row header (breadcrumb with job, room and alternative; stage tabs; save, undo/redo, ⌘K, File ▾); Shop and Business sub-tabs. Old workspaces render unchanged inside the new shell. Rooms and alternatives move to the breadcrumb; the room tabs stay until W5 | `App.tsx`, `RoomTabs.tsx`, `AltTabs.tsx`, `styles.css` | `check:usability` (all views, MacBook sizes and iPad); inventory; every old tab reachable at ≤ 2 clicks |
| **W2** | **Design toolbar and status bar:** one 40 px tool row (Add ▾, Select, Measure; 3D, Plan, Elevation ▾; Orbit ▾, Show ▾; Capture ▾; Focus and panel toggles); zoom, frame and reset in the corner; the status bar (issues list that selects and frames, selection, view and pointer, the price chip per D4). Removes the floating view tools, the add toolbar overlay and the issue overlay | `ViewTools.tsx`, `AddToolbar.tsx`, `App.tsx`, new `StatusBar.tsx` | `check:layout`: nothing overlaps the viewport except the corner cluster; no control outside the viewport at 1280×800; `check:browser-design` |
| **W3** | **Panels:** collapsible and resizable Outline and inspector slots; focus mode (F); `[` and `]`; widths and visibility persisted; breakpoints as specified | `App.tsx`, new `Panel.tsx`, `styles.css` | resize, persist, reload and reset in a browser test; viewport ≥ 668×690 at 1280×800 and full width in focus mode |
| **W4** | **One inspector:** merge the right-panel Inspector and the floating Editor into one docked inspector with collapsible sections (Size & placement, Openings, Finish, How it's built, Top/base & mouldings, Proposal/notes & drawings, Cut parts, Issues). Nothing selected shows Room, ceiling, openings and Job actions; a group shows the group panel. Double-click opens and scrolls to a section. The Editor window is retired after the parity check (D2) | `Inspector.tsx`, `Editor.tsx`, `PanelInspector.tsx`, `GroupPanel.tsx`, `RoomDetails.tsx` | **field parity:** every field and button in each Editor tab is present in the inspector (automated by DOM labels per cabinet kind: base, wall, tall, corner, pilaster, shelf, mantel, panel, opening, coffer, ladder); `npm test`; `check:design` |
| **W5** | **Outline and Library:** a project hierarchy (rooms → walls → cabinets; room items; reference scans), with click to select, double-click to frame, issue dots and right-click; the Library (catalog and My cabinets, drag to place); the Add palette; the **context menu** from the action registry | new `Outline.tsx`, `Library.tsx`, `AddPalette.tsx`, `ContextMenu.tsx`; `Sidebar.tsx` retired | keyboard navigation of the tree; context-menu actions equal the inspector's; inventory |
| **W6** | **Other workspaces:** move Orders and the job cut list into Shop; Present stage (Rendering + Present + Issue); Estimate (Quote) open time; Drawings toolbar one row (UX-31); Business right column (UX-30); Clients timeline column (UX-34); Part and Furniture builders per D3; Shop standards into Settings | `Rendering.tsx`, `Present.tsx`, `Quote.tsx`, `Drawings.tsx`, `Business.tsx`, `Clients.tsx`, `PartsTable.tsx`, `Sidebar.tsx` | `check:presentation`, `check:browser-present`, `check:drawings`, `check:costs`; quote figures identical before and after |
| **W7** | **Consistency pass:** tooltips (label · key · one sentence), icons from one set, the `?` shortcut sheet, ⌘K showing shortcuts | `actions.ts`, `Commands.tsx` | lint-style check that every registry action has a label, and that keyed actions show their key in the tooltip |
| **W8** | **Responsiveness:** profile selection (260–505 ms measured in the dev build with software GL) and the Quote open (343 ms) in the production build; memoize the scene rebuild on selection-only changes; virtualize long tables if profiling shows a need. **Live estimate recalculation (carried from W4):** time a full `priceQuote` after a typical inspector edit (width, a door style, a material) on the sample kitchen and on the largest benchmark job; measure the status-bar estimate's 350 ms debounce from edit to updated total, and the inspector's own layout and price work per keystroke and per committed edit (W4 left one inspector mounted instead of two). Targets: an edit commits and repaints within one frame budget (16 ms) without the estimate; the estimate updates within 500 ms after the last edit; typing in a field never waits on pricing. If it is over budget: memoize per-cabinet pricing and recompute only changed cabinets, or move `priceQuote` to a worker | `three/Scene.tsx`, `store.ts` selectors, `Quote.tsx` | before and after timings in the production build at 1280×800, recorded in `benchmark-results.csv`; no visual change in the render tests |
| **W9** | **Mobile integration, behind a flag, after the identity decisions:** the `src/exchange/` port; the manual-file adapter (open a `.csx` and review against the issued base); Inbox and review drawer; reference-scan overlay; "Also send to the iPad" in the issue flow. The sync-lab adapter is a later increment | new `src/exchange/*`, `Inbox.tsx` | the fictional fixtures from `mobile-exchange/fixtures`; review, approve and reject; replay adds nothing; the design, pricing and issued files are byte-identical after approval |

**W4 as built (2026-12-10).** One docked inspector (`src/ui/DockedInspector.tsx`, `InspectorSection.tsx`) replaces the floating Editor and the old right-panel Inspector. Its contents depend on what is picked: one cabinet, a wall panel, several picked (the group panel), a room element (ceiling and coffers, lighting, ladder, sections and details, a door or window), or nothing (the room: whole-job actions and the room's elements). Each former Editor tab is a folding section; which sections are open is kept per device. Double-click and every former "open the editor" path now pick the item and reveal its section. The Editor was removed only after `check:inspector` (field parity on 50 Add-palette items) passed.

**Future integration requirements registered for Codex's scan-to-design work (not built in W4).** The docked inspector is where these will go; W4 adds no placeholder UI:
- **Measurement tools.** A Measure tool in the Design tool row (W2 left it out because there is no measure function yet): point-to-point and wall-to-wall distances in 3D, Plan and Elevation, snapping to scan geometry once a reference scan is loaded. Results can be copied into an inspector dimension field. It is read-only, so a measurement never moves the design.
- **Field-verified dimension controls.** Each dimension field (room walls, ceiling height, openings, and the cabinet width, height and depth in Size & placement) can carry a provenance state: designed, field-measured (by hand, with who and when), or scan-derived (with the scan's id and tolerance). Verified values show a mark next to the field; editing one asks before discarding the verification. The existing Lock width, height and depth controls stay separate: a lock means "don't resize on fit", not "verified".
- **Scan discrepancies.** Differences between the design and a reference scan are listed as Issues (the same section and status-bar list), selecting and framing the item. They never block pricing or drawings unless the owner chooses that later.
- **Boundaries.** The same as W9: the scan and the exchange format stay behind the platform-neutral contract; the desktop shows and reviews scan data but does not reimplement capture, and nothing is applied to the design without an explicit approval.

**W5 as built (2026-12-10).** The left panel is three tabs: **Outline | Library | Shop standards** (the chosen tab is kept per device). It replaces the old Cabinets | Room | Shop standards tabs; nothing was dropped:
- **Outline** (`src/ui/Outline.tsx`, pure tree in `src/model/outline.ts`): room › walls (cabinets, wall panels, doors and windows in order along the wall) › Islands › Room components (ceiling and coffers, lighting, rolling ladder when present, sections and details). Click picks (Shift or ⌘ adds), double-click frames a cabinet or shows a wall's elevation, right-click opens the context menu. Picking anywhere else marks the row and scrolls it into view. Groups open and shut and stay so per device; search (every word) keeps the rows above each match; an eye per row hides or shows items in the view (`Show hidden (n)`); issue badges add up to the room's count. Keyboard: a WAI-ARIA tree (arrows, Home/End, Enter, Space, Shift+F10).
- **Hierarchy levels for later.** The tree is built from a list of rooms that may carry a **property**, a **floor** and **reference scans**. A property or floor level appears only when it tells rooms apart (two floors, two houses); a scan group appears under its room only when that room has scans, marked "reference only". None of these are in the project model yet; the unit checks build them from fictional inputs, so they can arrive with Codex's scan work without reworking the outline. Other rooms are one row each (picking one switches to it), so a large job stays short. No mobile UI was added.
- **Library** (`src/ui/Library.tsx`): search, "Adds to" (the wall in view, or a chosen wall), My cabinets first, then the catalog groups as compact folding sections, then Wall finishes. "Save … to My cabinets" (Library, inspector, or right-click) keeps the whole cabinet.
- **Room settings** (job name, room size, finishes and the rest of the old Room tab) are in the inspector when nothing is picked, as folded sections under Whole job and In this room.
- **Context menu** (`src/ui/ContextMenu.tsx`): the registry's actions marked `context` (Show in the inspector, Duplicate, Pick everything on this wall, Show this wall's elevation, Hide in view, Save to My cabinets…, Delete, Frame selection), with their keys. The same actions run from keys, the palette and the menu. Opened from a row, the 3D view or the 2D view.
- Not built: drag from the Library into the view (adding goes to the chosen wall's first open spot, as before); multi-room search (other rooms are searched once opened).

**W6 as built (2026-12-10).** The remaining workspaces were audited screen by screen at 1280 px and fixed where they fell short; nothing was dropped:
- **Purchasing.** Design's right panel is the inspector only. Its old **Orders** tab is now **Shop › Orders** (release, doors and drawer fronts, drawer boxes, hardware, lighting, beadboard and mouldings, the drawer box calculator; the same components and numbers as before). Its **Cut list** tab duplicated **Shop › Cut lists** ("Parts from the design") and is retired. The inspector's Whole job section links to both ("Orders for this job…", "Cut list for this job…"), and both are in ⌘K.
- **Drawings.** The sheet toolbar stays one row at 1280 px: the hints shrink with an ellipsis (full text on hover) and the buttons and zoom figure are never cut.
- **Business.** Its side navigation is a left-aligned list with the current view marked (`aria-current`), replacing the centred links.
- **Furniture and parts.** Card captions wrap instead of spilling out of the card. Builders stay reachable from Add ▾ and their stage tabs.
- **Clients.** With no client linked, the right column also shows a job's stages, so the column isn't left almost empty.
- Left as they were after the audit: Present and Quote (they already fit), Settings (it already hosts Shop standards), the estimating pages (their speed is W8's job).

**W7 as built (2026-12-10).** One name, one key and one tooltip for each action, wherever it appears:
- **Keys.** `?` opens a keyboard shortcut sheet built from the action list (plus the keys the app answers outside it: arrows, ⇧-click, ⇧F10, the outline's keys). It is also in ⌘K and the File menu. ⌘K shows each action's key beside it. Keys are written for the device: ⌘Z on a Mac, Ctrl+Z elsewhere, in tooltips, menus, the context menu and the sheet. Buttons that wrote their key by hand (Focus, Add, the elevation menu, the panel toggles) now read it from the action.
- **Tooltips.** Every action's tooltip has the form "Label (key) · one sentence." The panel toggles had out-of-date text (the right panel "cabinet, cut list and orders"); they now name the outline, library and shop standards, and the inspector.
- **Terms.** On-screen text named screens that no longer exist ("the Quote tab", "the Rendering tab", "the Orders tab", "Sheet cutlist", "the Business tab"). About 40 strings now use the shell's names (Estimate, Present, Shop › Orders, Shop › Cut lists, Planning & books); "cutlist" is "cut list" in text.
- **Icons.** One glyph per meaning (`src/ui/icons.ts`); the three look-alike close marks (✕) are ×.
- **Control behavior and privacy.** While presenting to a client, no shop shortcut runs behind the customer's view. Before W7, Delete, ⌘Z, A and H still acted on the hidden design. In a meeting, only undo and redo reach the design.
- **Checks** (`check:workspace`): labels and hints follow one form; an action has keys exactly when it shows one; keys are spelled out off a Mac; the sheet lists every key; `?` opens it (not while typing); no old screen names in what people read; no stray glyphs. `check:shell` checks the sheet, the keys in ⌘K, the File menu, the tooltips on this device and the Present lock.

**W9 integration contract (from Codex's M3-D.11 desktop handoff, `origin/mobile/m3d11-commissioning` at ed15774, `docs/mobile/M3D11-COMMISSIONING-HANDOFF.md`; reviewed during W2–W3, nothing implemented yet).** The desktop redesign hosts the mobile exchange; it does not absorb it:
- Issuance, exact-base validation and the local archive stay behind `workspace.mjs` and the platform-neutral CSX contract. The desktop calls that boundary and never reimplements it.
- The sync controls are a small review/publishing panel (or the existing scoped client drives them). The desktop passes in only the selected project's identity and the issued or verified return URL.
- An issued document is immutable. Manual `.csx` import and export are offered from the same workspace, so nothing depends on a network connection.
- Network submission, owner publication and local archive approval are shown as three distinct states, never merged into one "synced".
- Review-key custody stays separate. The owner authenticates at the decision itself. Shop Clock authentication is not reused, and sync is not attached to QuickBooks.
- Limits to respect in the UI: 64 projects per enrollment, 256 MiB per package. Open on the mobile side: MS-034 (blank simulator launch).
- W2–W3 add no permanent mobile toolbar or tab; the panel appears only behind the W9 flag.

**Integration gate after W4, W6 and W9:** the full suites (`npm test`, `check:design`, `check:browser-design`, `check:drawings`, `check:costs`, `check:presentation`, `check:browser-present`, `check:usability`, `check:browser`, `check:failures`, `bench`, `verify-*.py`). Exact commands and counts go in `VERIFICATION.md`.

## Independent testing and visual verification

- **`check:layout` (new):**
  - at 1280×800, 1440×900, 1512×982 and iPad landscape and portrait, it measures the header and chrome height, the viewport rectangle and the fraction of it covered by other elements;
  - it checks for controls outside the window and for overlapping toolbars and panels (bounding boxes);
  - it reports the number of controls per workspace;
  - thresholds come from `PROPOSED-WORKSPACE.md`.
- **Screenshot set per increment:** the same states as `current/`, compared side by side by a reviewer (not pixel diffs; the 3D uses software GL).
- **Independent review** on GitHub before each integration gate. The reviewer re-runs `check:layout` and the inventory check.
- **Not covered by synthetic tests:** real MacBook trackpad gestures, a Retina display's real GPU performance, and physical iPad touch. These are stated as unverified until the owner tries the build.

## Risks and how they are handled

| Risk | Handling |
|---|---|
| Losing a function in the move | The W0 inventory is checked at every increment |
| Muscle memory (13 tabs, the editor window) | ⌘K finds every old name ("Sheet cutlist", "Rendering", "Quote" all resolve). For W1–W4 a temporary "Classic layout" preference is offered if the owner wants it, removed after W6 |
| Inspector merge regressions (the largest file, 1,727 lines) | Field-parity test per cabinet kind before the Editor is removed; the old Editor stays reachable until parity passes |
| Price visible to a customer during a meeting (D4) | Hidden in Present and Meeting; a per-device toggle |
| Mobile scope creep | W9 only after the identity decisions; behind a flag; no permanent UI while off |

## Not in this sprint

New financial features, QuickBooks work (CS-642 to CS-652 stay in `BACKLOG.md`), native iOS changes, merging the mobile branch, deployment.
