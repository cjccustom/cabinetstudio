# Desktop UI/UX audit (sprint/ui-workspace)

- **Base:** `sprint/bookkeeping-7c` at 82f92c4. This is the latest desktop checkpoint. It contains every earlier desktop sprint, including `sprint/usability` (6.5, 1d33f19), render quality, component materials, shop drawings and job costing.
- **Method:** the Vite dev build with the built-in sample kitchen (fictional) in Chromium (Playwright, software WebGL).
  - Every one of the 13 workspaces was captured at 1440×900 and 1280×800 (MacBook Air 13" and 14"/16" scaled sizes).
  - Design was also captured with a cabinet selected, with the full editor open, and in plan and elevation.
  - Element bounds and timings were read in the page. Screenshots are in `current/`.
- **Scope:** the audit and proposal only. The application code is unchanged on this branch.

## What the 6.5 usability sprint already fixed (kept)

CS-627 fixed control sizes (24 px minimum, 40 px on touch), labels, keyboard access to the room tab's remove control, no sideways scrolling, a visible focus ring, and the save status staying in view. `check:usability` covers 39 views. None of that is reopened here.

6.5 measured **accessibility**. It did not measure **layout economy or workflow cost**, which is what this audit covers.

## Measurements (1280×800 unless stated)

| Measure | Today | Notes |
|---|---|---|
| Header height | **135 px (17% of the screen)** | Three rows: brand + room/alternative buttons; 13 workspace tabs; view tabs + Undo/Redo/Present/Project file/New |
| 3D viewport | 628 × 665 px | 41% of the screen. At 1440×900 it is 788 × 765 |
| Overlays on the viewport | Two rows of view tools (77 px, 18 controls); the add toolbar (105 px, 13 buttons, two rows); the issue bar | About 27% of the viewport's height. `check:layout` (W0), sampling the area, measures **38% of the viewport covered** (the issue bar included) |
| Header buttons | 26 | Plus 13 workspace tabs |
| Controls on the Design screen | 100 | With a cabinet selected, the right panel adds 39 controls and scrolls to 1,168 px |
| Workspace switch | 4–82 ms; **Quote 343 ms** | Dev build, second visit, software GL. To re-measure in the production build |
| Selecting a cabinet | **260–505 ms** to the next frame; a no-op edit takes 472 ms | Dev build, software GL. Noticeable lag; profile in the production build (W8) |
| Console errors | 0 | |

## Findings

IDs are `UX-nn`. Severity is how much the finding costs in everyday use.

### Shell and navigation

| ID | Sev. | Finding | Evidence |
|---|---|---|---|
| UX-01 | High | **13 equal-weight workspace tabs** mix four different jobs: selling (Dashboard, Clients), designing a project (Design, Part builder, Furniture builder, Rendering, Drawings, Quote), the shop (Sheet cutlist, Solid wood, Job & clock) and the business (Money, Business). Nothing shows which belong to the open job and which are company-wide. | `App.tsx:118-131` |
| UX-02 | High | The header takes three rows (135 px). The job name, `+ Room` and `+ Alternative` sit on row 1, the workspace tabs on row 2, and the view tabs and file actions on row 3. Row 3 is mostly empty outside Design. | `current/1280-Design.png` |
| UX-03 | Medium | The job's rooms and alternatives are header tab rows (`RoomTabs`, `AltTabs`) that grow with the job and compete with the workspace tabs for width. | `App.tsx:112-113` |
| UX-04 | Medium | **Duplicate entry points.** Present is in the header and in Rendering. The job cut list is in the right panel's Cut list tab and in the Sheet cutlist workspace. Orders is a right-panel tab with seven stacked sections (Release, Eagle, Hardware, Lighting, Beadboard, Moulding, Door order) that fits no workspace. | `App.tsx:229-276` |
| UX-05 | Medium | Command search (⌘K) exists, but nothing on screen mentions it. | `Commands.tsx` |
| UX-06 | Low | Project file and New are top-level buttons on every screen, although they are rarely used. | |

### Design workspace

| ID | Sev. | Finding | Evidence |
|---|---|---|---|
| UX-10 | High | **Floating view tools overflow the viewport.** The row starts at x = 247 and covers the left sidebar's "Shop standards" tab at 1280 wide. It is two rows: camera and display, then capture (Use as cover, Add to drawings, Photo render, Save this view). | `current/1280-Design.png` |
| UX-11 | High | **The add toolbar floats over the model.** It has 13 large, uncategorized buttons in two rows (Island … Sections) at the bottom of the viewport, which is where the base cabinets are drawn. The cabinet catalog is a separate list in the left sidebar. "Adding" has two homes with different behavior. | `AddToolbar.tsx`, `Sidebar.tsx` |
| UX-12 | High | **The editor duplicates the inspector.** Double-clicking opens a 780 × 688 floating window with the same Size & placement fields that the right panel already shows. Both copies are on screen at once. The window covers most of the model it edits. | `current/1280-Design-editor.png` |
| UX-13 | Medium | The right panel shows the everyday subset of settings. The rest needs a double-click (editor tabs) or the "Show every setting in this sidebar" checkbox. That gives three modes for one inspector. | `App.tsx:240-241`, `Inspector.tsx:65-72` |
| UX-14 | Medium | **The issue bar covers the model and is cut off.** It is a red box over the bottom of the viewport, partly hidden by the add toolbar, and shows at most three messages. Clicking an issue doesn't select or frame its cabinet. | `App.tsx:221-226` |
| UX-15 | Medium | No context menu on cabinets. The actions are spread across the panel bottom (Duplicate, Hide in view, Open doors, Delete, Save to My cabinets), keyboard shortcuts (⌘D, Delete) and the editor. | grep: no `onContextMenu` in design |
| UX-16 | Medium | No project hierarchy. Cabinets can be found only by clicking them in the view. There is no list by room, wall or run, so a hidden or off-screen cabinet is hard to reach. Issues can't point at a list row. | |
| UX-17 | Medium | The left sidebar has three tabs (Cabinets, Room, Shop standards). Room and Shop standards are job-wide settings in a design-time sidebar, and Shop standards is company-wide. | `Sidebar.tsx:24-40` |
| UX-18 | Medium | **Panels are fixed width** (272 px and 380 px; 240/330 under 1200 px). They can't be collapsed or resized, and there is no focus or full-screen design mode. Only the "show every setting" choice is remembered. | `styles.css:39-44,190` |
| UX-19 | Low | The view tabs (3D, Plan, Back, Left, Right, Front) sit in the header, away from the other view controls in the viewport. | |
| UX-20 | Low | The empty-selection panel offers two one-off bulk actions as buttons ("Pick everything that reaches the ceiling", "Lift-up doors on every upper"). They are useful but undiscoverable elsewhere. | `App.tsx:249-252` |
| UX-21 | Low | Tooltips are inconsistent. Some buttons have long sentence tooltips, many have none, and shortcuts appear only on Undo and Redo. | |

### Other workspaces

| ID | Sev. | Finding | Evidence |
|---|---|---|---|
| UX-30 | Medium | **Business:** the right column (380 px) is empty on every Business page. Navigation is a centered list of links in the left column, above owner settings fields. | `current/1280-Business.png` |
| UX-31 | Medium | **Drawings:** the sheet toolbar is clipped. "Add dimension" is cut off and the hint text wraps into the zoom controls at 1280. | `current/1280-Drawings.png` |
| UX-32 | Medium | **Quote** is the slowest workspace to open (343 ms). Seeing the price after a design change takes two workspace switches. | perf run |
| UX-33 | Low | **Rendering:** the left column mixes "pictures of the design" instructions, a photo-of-the-room flow and Gemini revision. The middle is an instructions page until a picture exists. | `current/1280-Rendering.png` |
| UX-34 | Low | **Clients:** the right column holds only the Dropbox explanation for a new client. The left list is short and inset. | |
| UX-35 | Low | **Part builder and Furniture builder** are full workspaces beside Design, but they make things that go into the design or the shop library. | |
| UX-36 | Low | Each workspace has its own three-column layout with its own fixed widths. The left/main/right convention is the same, but the content of each column type isn't. | |

### Cross-cutting

| ID | Sev. | Finding |
|---|---|---|
| UX-40 | Medium | No single action registry. The same action (duplicate, hide, delete, present, save view) is wired separately in each place, with different labels and tooltips. Shortcuts exist for undo, redo, ⌘K, ⌘D, Delete, arrows and Escape, but not for views, panels or tools. |
| UX-41 | Medium | **No mobile integration surface on the desktop.** The M3-D work (below) runs through the command-line adapter and a separate Mac app (Exchange Desk). Adding it as more tabs would worsen UX-01. |
| UX-42 | Low | The MacBook sizes work without sideways scrolling (6.5). The layout doesn't adapt beyond one breakpoint at 1200 px, though, and the panels take 51% of the width at 1280. |

## Review of the mobile milestone (`mobile/m3d10-app-sync` at f80ce47)

- **Base:** 1f2f6b1 (`main`), which is older than this desktop checkpoint.
- **Changes:** native iOS (Lab, Consultation, Shop Clock), `mobile-exchange/` (the CSX v2 adapter, a sync lab with TLS, durable store, receipts and restore fence), the macOS Exchange Desk, docs and portal clock changes. **No desktop `src/` changes.**
- **What the desktop must eventually do:**
  1. issue a project package (proposal, drawings, renderings and photos, with a stable project, room and revision ID map);
  2. receive returns: RoomPlan or legacy room scans, and visit returns with notes, decisions, measurements, site photos and annotated PDF copies;
  3. let the owner review against the exact issued base and **explicitly approve or reject**; approval never changes the design, pricing or issued documents.
- **Their stated preconditions:** agree the authority namespace, the approved PII subset, the project and room catalog, and the issuer identity before any application integration. Device runtime, Keychain, Local Network permission and LAN transport remain unverified (their own note).
- **Fit with this proposal:**
  - publishing becomes an action of the existing issue flow (Present → Issue), not a new tab;
  - returns arrive in one header Inbox with a review drawer;
  - approved scans show as a reference overlay under the room in the Outline.
  - Integration sits behind an `ExchangePort` module (see `PROPOSED-WORKSPACE.md`, Mobile). It is not built in this sprint.
- **Not merged or rebased here.** The branch stays separate, as CLAUDE.md requires for native iOS work.
