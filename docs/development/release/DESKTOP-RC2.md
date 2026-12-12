# Desktop release candidate 2: release, installation and rollback

Branch `release/desktop-rc2`, from the accepted consolidated baseline `integration/w9` at `e48a857`. The exact SHA and the test record are in [VERIFICATION.md](../VERIFICATION.md#desktop-release-candidate-2-releasedesktop-rc2) and [PROGRESS.md](../PROGRESS.md). This is a desktop release only: it does not need the combined portal deployment or the mobile commissioning, and it changes neither. Nothing below has been done; each step marked **approval** waits for the owner.

## What changes for the shop

- **Saving fails closed.** The shared working copy on a device is written only while the browser can coordinate windows (IndexedDB or Web Locks; every current Safari, Chrome and Edge has both). If it can't, the status bar says **Saving paused · kept in this window**, the last good project is left as it was, and each change is kept as that window's draft. Nothing is written over another window's work.
- **A window that stops mid-save loses nothing.** Each change is first kept as the window's draft. When a window closes, crashes or loses power before its save is confirmed, the next window to start continues the change if it builds on the saved copy. If another window saved since, the change goes to **Project file › Recovery copies** instead.
- **Consultation exchange stays off** unless it is ticked in Settings on that device. Leave it off until the physical commissioning with the iPhone and iPad is accepted.
- **Engineering, pricing, estimating and manufacturing are unchanged.** For the same projects, the benchmarks are byte-identical to rc1 once IDs are masked, and saved projects give the same estimate, parts, hardware, design checks and release status in this build, in rc1 and in production `main` (`npm run check:compat`).

## Where the app and its data live

The app runs as a claude.ai artifact. Two kinds of data matter:

| Data | Where | Moves with |
|---|---|---|
| The open design, recovery copies, drafts, layout preferences | This browser's storage for the artifact's origin | The artifact (same URL). Copy a design out with Project file, or save it to the client's Dropbox folder |
| Shop data: jobs, clock, prices, saved cabinets, templates, purchases | The artifact's shared database | The artifact (same URL) |
| Client jobs | Dropbox (Clients › Save) | Dropbox, independent of the app |

A **separate** artifact has its own storage and its own empty shop database. That makes a separate artifact safe for a trial, and an update **to the same artifact URL** the way to carry everything forward.

## Starting safely (no disruption to existing projects)

**Stage A: trial, side by side** (approval: publish a separate private artifact)
1. Publish RC2 as a **new private artifact**. The current app and every project in it are untouched: different origin, different storage, different shop database.
2. In the current app, open a real job and copy it out (Project file › Copy, or save it to Dropbox). Open it in RC2 (Project file › paste, or Clients › open from Dropbox).
3. Compare the estimate total and the cut list with the current app. They should match exactly (the automated comparison already shows this for the fictional samples).
4. Work in RC2 for design only. Clock, prices and the saved-cabinet library are empty there by design: keep using the current app for those until Stage B.

**Stage B: cutover** (approval: update the existing artifact)
1. Back up first (next section).
2. Update the **existing** artifact to the RC2 build, keeping its URL. Its shop database and each device's storage carry forward. The first start in each browser reads the existing working copy as before; nothing is migrated or rewritten until the next change.
3. Check on the office computer and the iPad: open a job and confirm its estimate total; the status bar shows **On this device** or **Saved to Dropbox**, not *Saving paused*.

## Backups before cutover

1. **Every live job saved to Dropbox:** the status bar shows *Saved to Dropbox* for each.
2. **The design open on each device:** Project file › Copy, pasted into a text file kept outside the browser.
3. **Shop database export:** with the owner's approval, Claude reads the artifact's database and saves it as a private JSON file on the owner's computer, never in this repository.
4. **The current artifact version:** note it, and keep the build file it was published from (a rollback publishes that file again).

## Installation (the update itself, approval)

```
git checkout release/desktop-rc2      # at the SHA in VERIFICATION.md
npm ci
npm run build:preview                 # writes dist-preview/index.html (one self-contained file)
```

Then publish `dist-preview/index.html` to the existing artifact URL (Stage B) or as a new private artifact (Stage A).

## Rollback

- **How:** publish the previous build file to the same artifact URL. Nothing else is needed.
- **Projects:** a project saved by RC2 opens in rc1 and in production `main` with the same estimate, parts, hardware, checks and release status. Saved back by the older build and reopened in RC2, every field is kept, including room bindings and opening provenance (`check:compat`).
- **Device storage:** the drafts and save-register entries RC2 adds are ignored by older builds. Forward again after a rollback, a copy the older build wrote is the truth: RC2 never replaces it with its own older register record (tested).
- **Shop database:** RC2's changes are additive (a `templates` collection; an optional `costAck` on jobs). One caveat: an older build that rewrites a job drops that job's `costAck`, so its acknowledged missing-cost warnings show again.
- **Portal:** not involved. RC2 makes no portal change.

## Safari and MacBook

- The minimum is **Safari 15.4** (March 2022), set by `structuredClone`, `crypto.randomUUID`, `Object.hasOwn` and Web Locks. No File System Access APIs are used; folder picking uses `webkitdirectory`.
- **Safari can delete a site's stored data** after 7 days of browser use without a visit (its storage policy for script-written storage). The local working copy and recovery copies are a convenience, not the record: keep live jobs saved to Dropbox.
- Real Safari and MacBook runs are with Codex ([handoff](../integration/CODEX-HANDOFF-RC2.md)). This container has Chromium only.

## Remaining blockers before practical use

See VERIFICATION.md for the current state. At this checkpoint:
1. The independent review of this checkpoint.
2. Safari and MacBook verification by Codex (handoff above).
3. Owner approval for Stage A, then Stage B.

Not blockers for the desktop release: the combined portal deployment, the mobile commissioning, and the exchange (off by default).
