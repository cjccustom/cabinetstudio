# Proposed workspace: information architecture, layouts and workflows

**Owner approval, 2026-12-09:** the layout and decisions D1–D5 are approved as recommended. Implementation starts with W0 (`IMPLEMENTATION-PLAN.md`). The mockup is `mockups/workspace.html`, a static page with five states (`#design`, `#add`, `#focus`, `#inbox`, `#estimate`). Its screenshots are `mockups/proposed-*.png`. Every function that exists today keeps a home: see the mapping table.

## Principles

1. **The model gets the screen.** Nothing floats over the 3D view except a four-button zoom cluster in the corner. Tools live in one toolbar row, issues in the status bar, and properties in a docked inspector.
2. **One home per function, one inspector per selection.** No second editor window, no "show every setting" mode, no duplicate cut list or Present buttons.
3. **Group by job, not by feature.** The project's design-to-sale stages sit together. Company-wide work (clients, shop, business) sits apart.
4. **Less-used is one level down, never hidden.** Everything stays reachable by:
   - a labelled menu, a section or a stage;
   - ⌘K search (one action registry feeds menus, shortcuts and search);
   - a right-click menu that repeats the inspector's actions.
5. **Remember the layout per device.** Panel widths, open and closed panels, inspector sections, the last stage and the add category. These are never stored in the project file.

## Information architecture

```
Rail (48 px, left)    Header stages / tabs (one 44 px row)      Replaces today's
────────────────────  ───────────────────────────────────────── ─────────────────────────────────
Home                  —                                          Dashboard
Clients               —                                          Clients
Project  (open job)   Design · Estimate · Drawings · Present     Design, Quote, Drawings, Rendering,
                                                                 header Present; Part and Furniture
                                                                 builders open from Design (D3)
Shop                  Cut lists · Solid wood · Orders · Job & clock  Sheet cutlist, Solid wood, the right
                                                                 panel's Orders tab, Job & clock
Business              Money · (existing Business pages)          Money, Business (its seven pages keep
                                                                 their left list)
Settings (rail foot)  Shop standards · Templates · Connections   Sidebar "Shop standards" tab, drawing
                                                                 template settings
Header, right         Save status · Undo · Redo · ⌘K · Inbox · File ▾   Undo/Redo, Project file, New
```

The job, room and alternative become a breadcrumb in the header: `Sample kitchen ▾ / Kitchen ▾ / Design A ▾`. Rooms are also the top level of the Outline.

### Where every current control goes

| Today | Proposed home | Clicks today → proposed |
|---|---|---|
| 13 workspace tabs | 5 rail items + stage/tab row | 1 → 1 for the top level; 1 → 2 for a Shop or Business sub-page the first time, then 1 (the last sub-page is remembered) |
| `+ Room`, room tabs | Outline (rooms at top level, `+ Room` at its foot); breadcrumb menu | 1 → 1 |
| `+ Alternative`, alternative tabs | Breadcrumb `Design A ▾` (switch, add, duplicate, compare) | 1 → 2 |
| View tabs 3D/Plan/Back/Left/Right/Front | Toolbar view group: `3D`, `Plan`, `Elevation ▾`; keys 1–6 | 1 → 1 (3D, Plan); 1 → 2 or a key (a wall) |
| Stand in the room, Orbit/Pan, −/+, Reset, mouse/trackpad | `Orbit ▾` camera menu; zoom, frame and reset in the corner cluster | 1 → 1–2 |
| Walls, Plain, Open doors | `Show ▾` (also reference scans and issue highlighting) | 1 → 2 |
| Use as cover, Add to drawings, Photo render, Save this view | `Capture ▾`; S saves the view, ⇧P photo render | 1 → 2 or a key |
| Add toolbar (13 buttons) + sidebar catalog | `Add ▾` palette (A), categorized, opens on the last category; Library tab in the left panel; drag into the view | Room item 1 → 2 (palette remembers the category); catalog cabinet 1 → 1 (Library) |
| Sidebar Room tab | Inspector with nothing selected: Room, ceiling, openings, job actions | 1 → 1 (Esc or click empty floor) |
| Sidebar Shop standards tab | Settings › Shop standards; linked from the empty inspector | 1 → 1 |
| Right panel Cabinet (quick fields) + double-click editor (6 tabs) + "show every setting" | One docked inspector, collapsible sections in the same order as the editor tabs; double-click opens and scrolls to a section | see workflows |
| Right panel Cut list | Shop › Cut lists (job); Inspector › Cut parts (one cabinet) | 1 → 1 |
| Right panel Orders (7 sections) | Shop › Orders, with a section index | 1 → 2 |
| Drawer box calculator… | Shop › Orders, and ⌘K | 1 → 1–2 |
| Issue bar (overlay, three messages) | Status bar count → issue list; each issue selects and frames its cabinet | read-only → 2 to reach the cabinet |
| Header Present | Project › Present › Start presentation; ⌘K "Present" | 1 → 2 (or ⌘K) |
| Project file, New | `File ▾` | 1 → 2 |
| Empty-panel bulk actions (ceiling pick, lift-up doors) | Empty inspector › Job actions; ⌘K | 1 → 1 |

## Representative layouts

**Design at 1280×800** (`proposed-1280-design.png`):
- rail 48 px;
- header 44 px: breadcrumb, stage tabs, save, undo/redo, ⌘K, Inbox, File;
- tool row 40 px: Add, Select, Measure | 3D, Plan, Elevation | Orbit, Show | Capture | Focus, panel toggles;
- Outline 248 px; inspector 316 px; status bar 26 px.

| | Today | Proposed | Focus mode |
|---|---|---|---|
| Viewport at 1280×800 | 628 × 665, with about 27% of its height covered by overlays | **668 × 690, nothing covering it** | **1232 × 690** |
| Viewport at 1440×900 | 788 × 765, the same overlays | 828 × 790 | about 1392 × 790 |
| Header and tool chrome | 135 px | 84 px + 26 px status | 84 + 26 |

- **Selected cabinet:** the inspector header shows `B4 · Base cabinet · ‹ 4 of 11 ›`. Under it are Duplicate, Hide, Open doors and ⋯ (Save to My cabinets, Select run, Delete). Then the sections: Size & placement, Openings, Finish, How it's built, Top/base & mouldings, Proposal/notes & drawings, Cut parts, and Issues. Each section is collapsible, and its state is remembered.
- **Add palette and context menu** (`proposed-1280-add.png`):
  - The palette's categories are Recent, Base, Wall, Tall, Corner, My cabinets, Room items, Openings, Ceiling and Sections. A "Goes to: Back wall" target sits at its foot.
  - The right-click menu offers the cabinet's actions with their keys.
- **Focus mode** (`proposed-1280-focus.png`): F or the toolbar button hides both panels; the tools stay. F or Esc returns.
- **Inbox** (`proposed-1280-inbox.png`): a drawer over the inspector. See Mobile.
- **Estimate** (`proposed-1280-estimate.png`): today's Quote columns inside Project. The pricing engine and figures are unchanged (shown as placeholders in the mockup).
- **Other workspaces keep their three-column pattern**, with three fixes:
  - Business uses its empty right column for context, or the main column widens (UX-30).
  - The Drawings sheet toolbar becomes one non-wrapping row (UX-31).
  - Clients' right column holds the selected client's timeline, which is also where consultation returns are listed.

### Panels and responsiveness

| Width | Outline | Inspector |
|---|---|---|
| ≥ 1440 | open, 248 px (resizable 200–360) | open, 316 px (resizable 280–440) |
| 1280–1439 (MacBook Air/Pro scaled) | open, 232 px | open, 300 px |
| 1024–1279 | collapsed to a 40 px strip (icons for Outline and Library) | open |
| < 1024 (iPad portrait) | sheet over the view | bottom sheet |

- Dragging a divider resizes a panel; double-clicking the divider resets it.
- `[` and `]` toggle the panels, and F toggles focus mode.
- Stored per device under `cabinet-studio.workspace.v1`, with a "Reset layout" command.

### Shortcuts (one registry; shown in tooltips and in a `?` sheet)

| Key | Action |
|---|---|
| V | Select |
| A | Add palette |
| M | Measure |
| 1 / 2 / 3–6 | 3D / Plan / Back, Left, Right, Front elevation |
| F | Focus mode |
| `[` / `]` | Outline / inspector |
| Z | Frame selection |
| H | Hide in view |
| S | Save view |
| ⇧P | Photo render |
| ⌘K | Search and run |
| ⌘D | Duplicate |
| ⌫ | Delete |
| Arrows | Nudge (unchanged) |
| Esc | Deselect, close |
| ⌘Z / ⇧⌘Z | Undo / redo (unchanged) |

Tooltips follow one form: the label, then the key, then at most one short sentence. Long explanations move to the inspector's help text.

## Common workflows: steps today versus proposed

Counts are clicks or keys, excluding typing values. "View covered" means a window or overlay hides the cabinet being changed.

| Workflow | Today | Proposed | Change |
|---|---|---|---|
| Change a drawer height on a cabinet | click cabinet → double-click → Openings tab → edit → Done = **4** (view covered) | click → edit in Openings (open, remembered) = **1** | −3, view stays visible |
| Change how a cabinet is built | click → double-click → How it's built → edit → Done = **4** | click → expand section → edit = **2** | −2 |
| See one cabinet's cut parts | click → double-click → Cut parts = **3** | click → Cut parts section = **2** | −1 |
| Find and fix a layout issue | read the overlay (three shown) → find the cabinet in 3D → click → double-click → tab = **3+** and a search | status bar → click the issue (selects, frames, opens Issues with the fix) = **2** | −1, no search |
| Check the price after a change | Quote tab (343 ms) → back to Design = **2** | read the status bar = **0**; open Estimate = 1 | −2 (see decision D4) |
| Add a catalog base cabinet | (wall) → catalog item = **1–2** | Library → item = **1–2**, or A → item | same |
| Add an island or another room item | add toolbar button = **1** | A → item (palette opens on the last category) = **2** | **+1**, the trade for removing the 105 px overlay |
| Save a view and photo-render it | Save this view → Photo render = **2** | Capture ▾ → Save view → Capture ▾ → Photo render = **4**, or S, ⇧P = **2** | +2 by mouse, same by key |
| Switch room | room tab = **1** | Outline row = **1** | same |
| Switch alternative | alternative tab = **1** | breadcrumb ▾ → alternative = **2** | **+1** |
| Whole-job door and drawer order | Orders tab → scroll seven sections = **1** + scroll | Shop → Orders → section index = **2**, full width | +1, less scrolling |
| More room for the model | not possible | F = **1** | new |
| Review a room scan from the iPad | terminal: `adapter.mjs review` → copy token → `approve` (or the separate Exchange Desk) | Inbox → item → Approve = **3** | new, in the app |

Net effect: the frequent cabinet-editing paths get shorter, and the model is never covered. Three less frequent actions cost one more click by mouse: room items, alternatives, and capture without keys. They gain shortcuts and ⌘K. If the owner adds room items many times a day, the palette can show Recent first (default) or the room items can be pinned as a toolbar group (decision D5).

## Mobile coordination (no new permanent toolbars or tabs)

| Need (from M3-D) | Where on the desktop |
|---|---|
| Publish a project to the iPad | **Project › Present › Issue**, the flow that already freezes the proposal version. "Also send to the iPad" is one option of that issue, producing the CSX from the issued proposal, drawings, approved renderings and photos, with the stable project, room and revision map. |
| Mobile sync status | Header save-status area: "iPad: up to date / 1 waiting / offline", the same place as Dropbox status. |
| Received room scans | **Inbox** (one header icon with a count) → review drawer. After approval they show under **Outline › room › Reference scans** as an overlay toggled in `Show ▾`. They are marked "estimated" and never merged into design geometry. |
| Consultation visit returns (notes, decisions, measurements, photos, annotated PDFs) | Inbox → review → approve. Filed under the client's timeline (Clients) and the job's documents. Measurements are offered as suggestions in the inspector ("field: 96 1/4\"") and never applied automatically. |
| Explicit owner review | The review drawer shows the checks (issued base, checksums, signer, rooms) and what arrives. Approve and Reject are separate buttons; "Open full review" is a full-screen page for long returns. Approval files the return; it does not change the design, pricing, terms or issued documents. |

**Module boundary.**
- `src/exchange/` with one `ExchangePort`: `listIncoming`, `review(id)`, `approve(id, reviewToken)`, `reject(id, reason)`, `publish(issue)` and `status()`.
- Adapters: **manual file** first (open a `.csx` and run the existing review and approve logic), then the **sync lab client** once the identity and authority decisions in `PROJECT-EXCHANGE-V2.md` are made.
- The UI depends only on the port.
- The feature is off by default and needs no permanent UI when off. The Inbox icon appears only once exchange is enabled.

### Toward interactive iPad cabinet design

The same structure collapses for touch:
- the rail becomes a bottom tab bar;
- the Outline and the inspector become sheets;
- the tool row keeps its groups as icon menus.

Two foundations from this plan carry over directly:
- **one action registry** (label, icon, key, enabled, run, contexts), used by toolbar, menus, the context menu (long-press on iPad), ⌘K and shortcuts;
- **design edits as store commands** (already true: `commit`, undo and redo).

An iPad editor would issue the same commands against the same model. Two-way design editing across devices needs a design-revision merge policy. That is a later decision. Until then mobile returns stay review-gated and additive.

## Decisions for the owner

| ID | Question | Recommendation (approved 2026-12-09) |
|---|---|---|
| D1 | Adopt the 5-workspace structure (Home, Clients, Project, Shop, Business + Settings) and the Project stages Design · Estimate · Drawings · Present? | Yes |
| D2 | Replace the floating editor window with the docked inspector (double-click opens and scrolls to the section)? | Yes. The window duplicates the panel and covers the model |
| D3 | Part builder and Furniture builder: open from Project › Design (Add ▾ "Furniture piece…", "Custom part…"), or keep as Shop › Library? | From Design. They make pieces of the job |
| D4 | Show the live quote total in the design status bar? It's visible to a customer looking at the screen. | Yes, with a per-device toggle defaulting to on. It is hidden automatically in Present and Meeting |
| D5 | If room items are added often: pin a Room items group in the tool row? | No pin at first; the palette remembers the category. Revisit after a week of use |
