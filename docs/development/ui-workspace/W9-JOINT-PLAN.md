# W9 joint integration plan (desktop ↔ mobile)

**Status (2026-12-11): provisionally accepted by the owner with the five decisions below. Stages 1–5 (port, identity binding, consultation review, read-only reference overlays, measurement review) are built behind the flag, off by default; see `IMPLEMENTATION-PLAN.md` "W9 stages 1–3 as built" and "W9 stages 4–5 as built". Stage 6 (revision-based conflict protection, then editable scan-to-design for rectangular rooms) is built behind the same flag; see "W9 stage 6 as built".** Originally: Prepared at the end of CS-654 W8, against the desktop branch `sprint/ui-workspace` and Codex's mobile checkpoint `31594d1` (`origin/mobile/m3d11-device-commissioning`, "Add verified field review and revision-bound room application"). Codex's scan-to-design work was written against the desktop W3 checkpoint `902a7b7`. W4–W8 changed the workspace UI but not the room model, wall coordinates, cabinet placement, pricing or file format, so its assumptions still hold. The parity check in step 4 confirms this rather than assuming it.

## Owner decisions (2026-12-11)

| # | Decision | Where it stands |
|---|---|---|
| 1 | Store the stable location tuples in the portable project file and validate them against the authoritative exchange registry | Built (stage 2): `project.exchange.rooms[roomId]` holds Codex's tuple verbatim with the names at bind time; `checkBinding` reports another project, unknown, retired (with its current location), renamed, duplicate and orphaned bindings every time the folder is opened |
| 2 | The review drawer lives under Clients › Project, with contextual access from the Design outline | Built (stage 3): a folding section in Clients › the job; a room's right-click menu in the outline and ⌘K "Consultation review" open it, scoped to that room |
| 3 | Keep browser inspection and preview where feasible; archive writes need an authorised environment | Built (stage 1): the browser runs Codex's `workspace.mjs` catalog and review unchanged over a read-only in-memory file layer; every write throws "read-only here"; approving, issuing and changing locations stay in Cabinet Studio Exchange on the Mac |
| 4 | Verified measurement review is reachable during room design, not only from manufacturing release | Built (stage 5): Design › the room's inspector › "Site scan & measurements" shows Codex's comparison (design value, scan estimate, each reading with instrument, standing, observer and time, disagreements flagged), read-only; Clients › Consultation exchange keeps the visit view. Nothing is written to `release.measured` |
| 5 | Revision-based conflict protection before any editable cross-device synchronisation | Built for this device (stage 6, step 1): a window never saves over a newer copy from another window; applying a scan is refused unless the room's state digest, the job, its bindings, the authority and the exchange folder are exactly as previewed. Still nothing is synchronised across devices: a sync adapter needs the same revision checks on its transport and is not built |

**Runtime check (asked for by the owner before relying on a Node bridge).** The desktop app is a browser app: one HTML file from Vite, opened over https or from disk. It has no Node process, no Electron or Tauri shell and no native bridge (checked in the source and build). Files come in only through file pickers. So the plan's "desktop shell's file layer" does not exist; Codex's native Cabinet Studio Exchange (Swift, running `workspace.mjs` with Node) is the authorised environment for archive writes, and the browser reuses Codex's modules read-only (see the implementation plan).

## What each side owns

| Concern | Owner | Desktop does | Desktop never does |
|---|---|---|---|
| CSX packages, issue and return manifests, archive, replay, approval binding | Codex (`mobile-exchange/adapter.mjs`, `desktop/workspace*.mjs`) | Calls a port under `src/exchange/` | Reimplements validation, writes archive files, reissues from the live design |
| Location identity `{propertyID, floorID, roomID}` | Codex (`workspace-identity.mjs`, opaque 1–128-byte tokens) | Stores the tuple on its rooms; shows names; groups the outline by ID | Invents a second ID scheme or derives IDs from names |
| RoomPlan decode, alignment, proposal, field review, apply/undo maths | Codex (`scan-to-design/*.mjs`, pure) | Supplies the design snapshot; shows the preview; runs the approved edit as one undo step | Copies scan estimates into editable dimensions |
| Room model, layout engine, pricing, drawings, release checks, manufacturing | Desktop | Stays authoritative (Codex's handoff says the same) | Lets the exchange modify any of these |
| Sync transport, device enrollment, notifications | Codex (sync-lab), later adapter | Shows three separate states: submitted, published, archived | Merges them into one "synced", or reuses Shop Clock or QuickBooks auth |

## Identity, first because everything binds to it

Today a desktop room is `{id, name}` (`src/model/rooms.ts`). `id` comes from `uid('room')`, except that a one-room job reports `'room-1'` until it is saved with a real id. A project has a permanent `projectId`. There are no properties or floors. W8 prepared the outline for this (`src/model/outline.ts`): it groups by `propertyId`/`floorId` when they're given and only labels groups with names, and its row keys are collision-free. Nothing in the model sets these fields yet.

Proposal:
1. Add an optional `location?: { propertyID: string; floorID: string; roomID: string }` and optional `propertyName`/`floorName` to each room (the active room's fields and `RoomTab`). Use **Codex's names and token rules** unchanged. `roomID` is the room's existing `id` when that is a valid token. A one-room job is given a real id the first time it is bound, never `'room-1'`.
2. Binding happens **once, explicitly**, the first time a job is issued to a device (or a CSX for it is imported). The desktop asks the exchange port for the job's identity record, which holds `workspace-identity.mjs`'s `locations`. It then writes the tuples onto matching rooms. Unknown or duplicate locations open the review drawer; nothing is matched by room name.
3. Renaming a room, property or floor changes only names. Retiring a room keeps its tuple (`retired: true` on the identity side). A schema bump is needed only if old readers must reject the new fields. They are optional and additive, so the current reader ignores them.
4. The outline then shows Property › Floor › Room only when there is more than one property or floor, as it does already from the fictional inputs in `check:workspace`.

Open question for Codex: should the desktop file hold the identity tuples (single source on desktop), or should it hold only `projectId` and look the tuples up in the workspace identity file each time? We recommend storing them in the design file, mirrored from the identity record at bind time and checked on every import. A design file opened on another machine then still knows its rooms.

## Steps (each a separate, reviewable commit behind the W9 flag)

1. **Port and flag.** Add `src/exchange/port.ts`, a typed interface: `identity()`, `issue()`, `inspect(file)`, `preview(candidate)`, `approve(candidate, binding)`, `reject()`, `scans(location)`. The manual-file adapter wraps Codex's Node modules through the desktop's existing file access. The flag `exchange` is off by default and is a Settings toggle, not a new toolbar or tab.
   Acceptance: with the flag off, every existing suite is unchanged, and one unchanged W9 archive imports identically before and after the flag is enabled (Codex's own criterion).
2. **Identity binding**, as above. Acceptance: synthetic jobs with two properties, two floors and a renamed room round-trip; a duplicate or unknown location blocks import with a review item; no ID is derived from a name.
3. **Review drawer** in Clients › the job (where Dropbox already lives), not in Design. It lists issued revisions (read-only), returned visits, scan revisions and attachments. Approve and reject are bound to the reviewed bytes, the issued base and the archive generation. It shows submitted / published / archived as three separate states. Acceptance: Codex's replay and competing-approval cases run through the port; a replay creates no second visit.
4. **Reference scan overlay** (read-only). Add a "Reference scans" group in the outline (already modelled, shown only when a room has scans, "reference only"). The overlay is drawn in 2D and 3D from `readRoomPlanExchange` output, with meters converted to inches once (`1 / 0.0254`) at the boundary, and it shows revision, freshness and alignment status. A parity test checks that Codex's `wallPose` (`room-application.mjs`) agrees with the desktop layout engine for every wall, offset and inset in the benchmark jobs. If it ever disagrees, the desktop engine wins and the module is fixed.
5. **Verified measurements.** Add a comparison table (design value, scan estimate, field readings with observer and method) in the Release panel's site-measurement section. That section already holds site measurements and tolerances (now in Shop › Orders). Use "Keep design dimension" or an explicit verified reading; reasons are required. Verified observations sit alongside the existing `release.measured` values and never overwrite them silently. Manufacturing release stays a separate owner decision.
6. **Scan-to-design proposal.** A preview shows the exact scan revision, the alignment and added or changed walls and openings. The apply is one undo step through the existing `commit`, so the existing undo stack is the undo. The desktop computes the design-state digest Codex's `revalidateRoomProposal` expects (stable JSON of the active room's `ROOM_KEYS`). Apply is refused when the digest changed after the preview. Replaying the same approved proposal changes nothing. Only rectangular four-wall rooms are applied; everything else stays a reference.

## What does not change

- Pricing policy, estimates, drawings, cut lists, orders and release checks. Verified with before/after digests of `review:benchmarks` outputs on synthetic jobs.
- Customer presentation: no scan, measurement or device data appears in Present or in the customer package. `check:browser-present`'s privacy checks get a case with a scan attached.
- No permanent mobile toolbar or tab. The overlay and the drawer appear only with the flag on and only where the job has exchange data.
- Native iOS work stays on Codex's branches, never on `sprint/ui-workspace`.

## Testing (revised policy)

- Targeted per step: the new unit checks in `check:workspace` (identity), Codex's `node --test mobile-exchange/scan-to-design/*.test.mjs` and sync-lab tests run unchanged from the desktop branch, and one browser check per step in `check:shell`.
- Full regression at the W9 gate, the same suites as the W8 release candidate.
- Synthetic fixtures only; Codex's fixtures are fictional. Physical capture accuracy, device sync and Build 5 behavior remain Codex's hardware gates and are not claimed by desktop tests.

## Risks

| Risk | Handling |
|---|---|
| Two identity models | The desktop stores Codex's tuple verbatim; the outline groups by it; there is no desktop-generated property or floor ID |
| Wall-pose maths duplicated in `room-application.mjs` | Parity test against the desktop layout engine (step 4); the desktop engine is authoritative |
| The design digest differs between sides | One shared function (desktop-owned, exported through the port), with a golden digest test on both sides |
| The Node-only modules (`node:crypto`, `node:fs`) can't run in the browser build | The port runs them in the desktop shell's file layer; the browser build gets a manual-file adapter limited to inspect/preview (WebCrypto), with archive writes disabled and saying why |
| Scope creep into sync transport | Transport, enrollment and notifications stay behind a later adapter, as in Codex's W9 requirements |

## Questions for the independent review

1. Should the identity tuples be stored in the design file (recommended) or looked up each time?
2. Is Clients › job the right home for the review drawer, or should it open from the Design outline's scan group?
3. Should the browser build offer inspect/preview at all, or should W9 be desktop-shell-only?
