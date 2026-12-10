# Desktop handoff — CS-654 workspace refinement: W5 (stop for independent review)

- **Branch:** `sprint/ui-workspace`. Not merged or deployed. W4 provisionally accepted at e342199.
- **What changed:** the left panel is **Outline | Library | Shop standards**. The Outline shows the job as room › walls (cabinets, wall panels, doors and windows in order) › Islands › Room components; picking works both ways with the view and the inspector; groups fold and stay folded; search, eye (hide in view), issue badges (each issue counted once, matching the status bar), a keyboard tree and right-click. The Library has search, "Adds to" (kept), My cabinets (save any cabinet, from the Library, the inspector or right-click) and compact catalog groups. The old Room tab's settings are in the inspector when nothing is picked, folded. One context menu (row, 3D or 2D) runs the same registry actions as the keys and ⌘K.
- **Prepared, not built:** the outline's tree takes rooms with a property, a floor and reference scans; those levels show only when they tell rooms apart. Nothing is in the project model yet, and no mobile UI was added.
- **Parity hardened:** `check:inspector` runs the hash-pinned W4 record (not the current palette), fails if a recorded item leaves the palette, and checks 12 representative edits with exact undo and redo. 197/0; the negative control fails as it should.
- **Kept:** engineering, pricing, drawings, manufacturing and project files (no model or file-format change; verify scripts 0 failures). `CabinetModel` is memoized (render output unchanged; render suite 37/37).
- **Known limitations:** CS-658 reload-after-storage checks are intermittent (one each in check:shell and browser-design this round, both passed on rerun); CS-655 unchanged; both need reliable persistence verification before the consolidated release. Large-job picking in 3D is ~1 s here with software WebGL (W8 to profile on a GPU). Not built: drag from the Library into the view; searching rooms that aren't open.
- **Screenshots:** `ui-workspace/w5/1440-{Outline,Outline-picked,Context-menu,Library,Inspector-room}.png`.
- **Next:** independent review of W5. Do not start W6 until it is accepted.

---

# Desktop handoff — CS-654 workspace refinement: W4 (stop for independent review)

- **Branch:** `sprint/ui-workspace`. Not merged or deployed. W2–W3 accepted at 2e2f36c; W4 code at 282c49c.
- **What changed:** one docked inspector on the right replaces the floating Editor and the old sidebar Inspector (D2). It shows what is in hand: one cabinet (name, ‹ › stepper, Open all / Close all, Issues, then one folding section per former Editor tab, then the actions); a wall panel; several picked (the group panel, its sections folding); a room element (ceiling and coffers, lighting, ladder, sections and details, a door or window, with "‹ Room"); or nothing (Whole job, In this room). Which sections are open is kept per device. Double-click and every former "open the editor" path pick the item and open and scroll to its section; in focus mode the inspector comes back.
- **Parity:** `npm run check:inspector` compares the docked inspector with a record of every Editor field and tab, taken on the pre-W4 build, for 50 Add-palette items. 145/0. The Editor was deleted only after it passed.
- **Kept:** keyboard (Esc order, Enter and Space on section headings, the W1 dialog rule), undo and redo, engineering, pricing, drawings and project files (no model or file-format change).
- **Fixed on the way:** CS-656 (one length edit took two undo steps), CS-657 (duplicate ids while the Editor was open).
- **Registered for later:** measurement tools and field-verified dimension controls for Codex's scan-to-design work; live estimate recalculation timing in W8. Both are in `ui-workspace/IMPLEMENTATION-PLAN.md`; nothing is built for them.
- **Known limitations:** CS-658: `check:render` and `check:browser-bankrules` are intermittent after a reload on file:// (also on W3); CS-655 is unchanged. The parity check runs in 2D mode. Real trackpad, GPU, Retina and iPad touch are unverified.
- **Screenshots:** `ui-workspace/w4/1440-Inspector-{room,cabinet,ceiling,group}.png`.
- **Next:** independent review of W4. Do not start W5 until it is accepted.

---

# Desktop handoff — CS-654 workspace refinement: W2–W3 (stop for independent review)

- **Branch:** `sprint/ui-workspace`. Not merged or deployed. W1 provisionally accepted at fb620be.
- **W2 (f35b4f9):** one Design tool row (Add ▾, 3D/Plan/Elevation ▾, Camera ▾, Show ▾, Capture ▾), the floating view caption, view tools, add toolbar and issue bar removed from the 3D view; a compact Add palette (A: search, Recent, catalog categories, My cabinets, Room items, Wall finishes, Furniture & parts); a corner cluster (zoom, frame Z, reset ⇧Z); a status bar (layout issues list, selection, view hint, estimate total with a per-device Settings toggle, never in Present or a meeting). View keys 1–6.
- **W3 (902a7b7):** dividers that drag, take arrow keys and reset on double-click; [ and ] fold the outline and inspector (toolbar toggles too); automatic widths by window size with a 420 px minimum view; focus mode (F; Esc lets go of the selection first, then leaves); everything kept per device in `cabinet-studio.workspace.v1`, and Settings › Reset layout.
- **Where things went:** `ui-workspace/inventory-map.json`. Screenshots in `ui-workspace/w3/`.
- **W9 contract:** Codex's M3-D.11 desktop handoff (ed15774) is recorded in `ui-workspace/IMPLEMENTATION-PLAN.md` under W9. Nothing mobile is built in W2–W3.
- **Known limitations:** no Select or Measure tool (there is no measure function to expose yet); Furniture and Parts stay as stage tabs until W6, though Add › Furniture & parts also opens them (D3); real trackpad, GPU, Retina and iPad touch are unverified (software WebGL in a container). CS-655: `check:browser-expenses` is unreliable (failed before W1, passed on W3), tracked separately.
- **Next:** independent review of W2–W3. Do not start W4 until it is accepted.

---

# Desktop handoff — CS-654 workspace refinement: W1–W3

- **Branch:** `sprint/ui-workspace`. Not merged or deployed. W0 accepted at 9a9b517.
- **W1 (shell):** daac47b. Rail, one-row top bar, stage tabs, File menu, Settings. Old names map in `ui-workspace/inventory-map.json`; after screenshots in `ui-workspace/w1/` (before: `ui-workspace/current/`).
- **Test navigation:** browser tests reach workspaces through `scripts/nav.ts` (`goTo`, `fileMenu`). Workflow test: `npm run check:shell`.
- **Known limitations:** `check:browser-expenses` times out before and after W1 (pre-existing); the floating view tools and add bar remain until W2; Furniture and Parts are stage tabs until W2 moves them to Add (D3).
- **Next:** W2 (design toolbar and status bar), W3 (panels and focus mode), integration gate, then stop for independent review. Do not start W4.

---

# Desktop handoff — CS-654 workspace refinement: audit and proposal

- **Branch:** `sprint/ui-workspace` from 82f92c4. Not merged or deployed. No application code changed.
- **Read first:** `ui-workspace/PROPOSED-WORKSPACE.md` (the layout and decisions D1–D5), then `UI-AUDIT.md` and `IMPLEMENTATION-PLAN.md`. Open `ui-workspace/mockups/workspace.html#design` (also `#add`, `#focus`, `#inbox`, `#estimate`) in a browser.
- **Next:** owner layout review (D1–D5), independent review, then W0 (inventory, preferences store, action registry, `check:layout`).
- **Mobile:** `mobile/m3d10-app-sync` (f80ce47) reviewed, not merged; desktop integration is W9, behind a flag, after the identity decisions.

---

# Desktop handoff — 7C (QuickBooks automation): current state

- **Branch:** `sprint/bookkeeping-7c`.
- **Sandbox worker:** deployed, separate from production. Owner steps are in `evidence/7B/SANDBOX-COMMISSIONING.md`.
- **Bank-rules workbook:** the format and tools are in `evidence/7C/BANK-RULES-FORMAT.md`. The real rule files and the review stay private.
- **Work packages:** CS-642 to CS-652 in `BACKLOG.md`.

---

# Desktop handoff — 7B review fixes and pending bank-feed rules

- **Branch:** `sprint/bookkeeping-automation`.
- **Base:** c449d0b.
- **Not deployed or merged.** No live QuickBooks calls or writes, no permission changes, synthetic data only, no credentials in git.

## Review findings, addressed

| Finding | Fix |
|---|---|
| Company and environment binding | Each proposal, review, decision, audit record, request id and execution carries the company id and environment. Every step refuses if the connection points elsewhere. One ledger per company and environment. |
| Concurrency | A `RecatLedger` Durable Object. Each state change is one atomic transaction: one open proposal per purchase; single-use reviews; claim before execute. Tested with simultaneous proposals, decisions and executions. |
| Bulk approval | Bound to the exact page: its proposal ids and revisions. Single use; expires after an hour; nothing ticked by default; changed or unseen proposals are skipped with a reason. |
| Verification | A separate read after the update checks every field and every line's account, including the ones that shouldn't move. |
| Uncertain outcomes | Marked uncertain, never re-sent blindly. Reconcile settles them: already applied, or retried once with the same request id, or left for you. |
| Permissions | Read, Propose (stores proposals; never changes QuickBooks) and Execute (changes QuickBooks, only as approved; never approves) are separate, with accurate tool descriptions, annotations and connector instructions. |
| Rule export | Every condition kept, most specific first. Unsupported or conflicting rules are rejected with the reason, never broadened. |

## Pending bank feed (your backlog)

**Business → Bank rules:**
1. open the bank or card statement CSV of the pending transactions (re-imports add nothing);
2. see what your rules would do;
3. make a rule from any uncovered line (merchant text suggested), and watch coverage go up;
4. save the QuickBooks rules worksheet: each rule exactly as it goes into Banking → Rules → New rule, in order, with auto-add off.

Everything is kept on this computer only.

**Why not an import file yet:** QuickBooks' rule import replaces all existing rules, and its file layout isn't published. It'll be built once matched to a file exported from your company.

## Tests

| Test | Result |
|---|---|
| `check:bookkeeping` | 46 |
| `check:browser-bankrules` | 8 (built app; screenshot in `evidence/7B/`) |
| `check:expense-review` | 40 |
| `check:business` | 97 |
| `check:portal` | clean |
| `tsc` | clean |

## Actions for you

1. Export your current bank rules once (Banking → Rules → Export) and keep the file private. With it I can make a merge-safe import file.
2. Approve the sandbox commissioning (`evidence/7B/SANDBOX-COMMISSIONING.md`): a separate sandbox worker, your development keys entered by you in Cloudflare.
3. Optional: allow `developer.intuit.com` for these sessions, to check the API points against Intuit's own docs.

Still open: CS-637A; the fireplace clearances; the job-costing visual check.
