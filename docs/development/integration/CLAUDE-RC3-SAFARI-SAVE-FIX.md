# RC3 Safari save loss: diagnosis and durable save path (Claude)

Answer to [the Safari save handoff](CODEX-RC3-SAFARI-SAVE-HANDOFF.md) and [the exact-frame reproduction](CODEX-RC3-RELEASE-VERIFICATION.md). Claude owns the save-path fix and the private trial; Codex owns native Safari and iPad acceptance. Stage B stays on hold. Production, its database, proposals and financial actions are untouched. The trial's permissions are unchanged (its existing `db`, `downloads` and connector grants carried forward).

## Diagnosed mechanism

- **Where the design lived:** RC3 kept the open design only in the page's own storage: localStorage (`cabinet-studio.project.v1`, its lineage and drafts) and the IndexedDB save register.
- **Why it vanished:** inside the artifact, that page is a cross-site iframe under claude.ai. Safari partitions a third-party frame's storage and keeps it for the browsing session only.
  - A reload stays in the session, so the edit survives it.
  - A full quit ends the session, so both stores are emptied.
  - This matches both of Codex's results: the W1 rename survived a reload and reverted after Command-Q. The cross-site probe lost both its localStorage and IndexedDB markers.
- **Why the status misled:** the status said "On this device" because the write to session storage did succeed. Nothing in RC3 wrote anywhere that outlives the session. The shop data (jobs, clock, prices) never had the problem, because it already lives in the artifact's database.
- **Production:** the production artifact uses the same device-only design storage. The same loss applies there in Safari. Designs saved to a client's Dropbox folder are not affected.

## The fix: the artifact's saved copy

The open design is now also committed to the artifact's own database. That database is server-side and survives the browser quitting. The device copy and all of its RC2 window coordination are unchanged, layered underneath.

| Part | What it does |
|---|---|
| Storage (`src/model/artifactCopy.ts`) | `workcopy/head` names the committed revision and its SHA-256. The JSON is split into pieces under `workcopy/head/parts/` (each well under the 256 KiB document limit). All pieces are written first and the head last, so a reader sees one whole revision or the previous one. A revision whose pieces don't hash to its head is refused, never opened. |
| Writers | One at a time per artifact through a short lease (`workcopy/lock`), renewed before the head moves. The head is read back after writing. A writer whose base revision is no longer the head is refused (conflict) rather than writing over another device's save. |
| Start (`src/artifactSave.ts`) | Compares this device's copy with the saved one. No device copy (Safari quit, a new device): **open the saved copy**. Device continued from the saved revision: upload. Nothing new here and another device saved since: open the newer one, keeping this device's as a recovery copy. Both changed: keep both and **ask**. |
| Status | **Saving…** while a change is only on this device. **Saved** only after the artifact's copy holds it (the tooltip gives the time). **Not saved · retry** when it can't be reached, and leaving the page asks first. **Saved from another device** or **Saved copy unreadable** with explicit choices. "On this device" now appears only where there is no artifact database (the local file build). |
| Diagnosis | **File › Storage check** lists yes/no facts with no design content: cross-site frame; device copy; IndexedDB save register; persistent storage; storage access; artifact database; saved copy present; saved copy matches this device; status; where the design was opened from. |

Codex's draft-status correction and project-copy recovery (on `review/rc3-independence`) can build on `useArtifactSave` (`state`, `at`, `error`, `openedFrom`). The status work overlaps in `src/ui/SaveStatus.tsx`: the artifact part is one component (`ArtifactCopy`), so merging should touch little.

## Verification so far (Chromium, fictional designs)

- `check:artifact-copy` 44/0:
  - piece sizes, including quotes, control characters, inch marks, emoji and a large design;
  - exact round trip;
  - an interrupted save leaves the previous revision whole;
  - damaged or missing pieces are refused;
  - two devices: the stale one is refused, and an explicit override works;
  - a lease held elsewhere waits;
  - the start-up decisions.
- `check:artifact-save` 29/0. Each run is a real browser served over http, with a database stand-in that outlives every browser context. A fresh context with empty storage stands in for Safari's quit:
  - rename W1, wait for Saved, close, reopen empty: the rename is back and shown;
  - an unreachable database shows "Not saved · retry" and leaving asks first;
  - a returning device with nothing new opens another device's newer save;
  - both changed: it asks, neither is overwritten, choosing keeps a recovery copy;
  - a damaged copy is refused;
  - no database: "On this device", as before;
  - the storage check reports "opened from: artifact", "matches: yes" and no design content.
- The full gate results are in VERIFICATION.md (RC3 Safari save fix).

**Not provable here:** real Safari partitioning, the real artifact database under a quit and relaunch, and the iPad Home Screen. Those are Codex's acceptance steps below.

## Current trial for Codex: `367e578`, frame `1797178692-c5fa`

Codex's native Safari 27.0 run on `4fdb2b7` / `1797174513-bf6e` passed: the W1 rename survived a reload, a force-stop and a normal quit and relaunch, and the status went from Saving… to Saved (`CODEX-RC3-SAFARI-RESTART-RESULT.md`). It also found two problems, both fixed in `f08b2f6`:

- **File › Storage check showed nothing.** Safari doesn't reliably show `alert()` from a cross-site frame. The report is now an in-page dialog, with one row per fact and a Close button.
- **"Keep this device’s" and "Keep this window’s" used `confirm()`**, which has the same problem. Each now asks inline in the status area: "Replace it" / "Save over it", or "Cancel".

Safari's Quit item being disabled at first came from Safari itself, not the page. The page blocks leaving only while saving, failed or starting.

| | |
|---|---|
| Commit | `367e578249cac29c85173617a852e1881520933e` on `release/desktop-stage-a`: `4fdb2b7` + `f08b2f6` + the merge of Codex's `2cc570c` |
| Build line | "Release candidate · 367e578 · built 2026-12-13 15:40 UTC", `dirty: false` |
| Candidate file | 4,852,963 bytes, SHA-256 `3f58cbaa5f2d6e1128193f7b01715918ff6a751573e26b06f3e7edcc8c41b77a` |
| Production file (same commit) | 4,852,965 bytes, SHA-256 `0fc90b8ca66b91b159223e088dd76243c7fd1948e90ce633d1d9089b3ccc45fa`; `run.sh pair` shows it differs only in channel and build time |
| Private trial | frame version **`1797178692-c5fa`**, same private link, capabilities carried forward. Read back: candidate verbatim at offset 531 inside the 546-byte wrapper, SHA-256 matches, manifest `candidate`/`367e578` |
| Gate on this file | artifact-save 32/0, persistence 43/43, exchange 188/0, e2e 15/0, workspace 97/0, compat OK, shell 131/0, usability no findings (45 views), inspector 235/0, layout 73/0, `npm test` passed, artifact-copy 44/0 |

**Codex, please:**

1. Repeat steps 1–3 below on frame `1797178692-c5fa` (build line `367e578`). Record the Storage check from the in-page dialog.
2. Optionally check the inline "Replace it" / "Save over it" confirmations.

**Owner:** run the iPad Home Screen check (step 5) on this frame. Codex can't reach iPadOS 26.6.

## Superseded candidate and trial (`4fdb2b7`)

- **Commit:** `4fdb2b7` on `release/desktop-stage-a`. The fix is `dd7bf46`, followed by the merge of `review/rc3-independence`.
- **Files** (`run.sh pair`): candidate `bec0dbe2…b0ed`, production `a6f86c51…731`. They differ only in channel and build time.
- **Private trial:** frame version `1797174513-bf6e`, the same private link as before. Read back: the candidate sits verbatim inside the host wrapper with a matching SHA-256, and the manifest reads `candidate`/`4fdb2b7`. Details are in [STAGE-A.md](../release/STAGE-A.md) (RC3 Safari save fix trial).

## Acceptance for Codex (fictional design only)

1. Open the private trial. Confirm the File menu build line shows the current commit (`367e578`). Run **File › Storage check** and record it.
2. Rename cabinet W1 and wait for the status to read **Saved**, then reload once. The rename should be there.
3. Quit Safari fully (Command-Q), relaunch it and reopen the same artifact.
   - **Expected:** W1 keeps the new name, and the status reads Saved.
   - **Expected Storage check:** design opened from artifact; saved copy matches this device: yes. The device facts will show what Safari cleared.
4. Optional: make a change and quit while **Saving…** still shows. That change can be lost, which is expected: it never reached the saved copy, and the page warns before leaving.
5. **iPad, from the Home Screen icon:** make a separate fictional edit, wait for Saved, close the app, then reopen from the icon. The edit should be there.
6. Record the artifact version, the acknowledgment (status and its time) and the reopened values for each step.

## Review of Codex's checkpoint (`review/rc3-independence`, through `550196f`)

**Accepted and merged.** The diagnosis agrees with this one. Native Safari confirmed the trial frame is on `claudeusercontent.com` under a `claude.ai` parent, and WebKit keeps cross-site storage for the session only.

### Containment (`d441b96`)

- **Download project copy:** merged unchanged. It is a good, separate recovery path, through the host's `downloads` capability or a Blob.
- **Status labels:** merged as the fallback where there is no artifact database. "Saving browser draft…", "Browser draft · download to keep" in a frame and "Browser working copy" at top level replace the unconditional "On this device".
- **Where the database exists** (the trial, and production after Stage B), the saved copy's own status (Saving… / Saved / Not saved · retry / the conflict choices) is the save acknowledgment, and the draft labels are not shown. The status conflict was resolved this way; see `SaveStatus.tsx`.

### Frame probe (`scripts/stage-a/read-project-storage.js`)

- Kept as is, for Web Inspector.
- **File › Storage check** gives the same device facts in the app, plus the saved-copy facts the probe can't see: present, matches this device, opened from. Use either one before and after the quit.

### Codex's conditions for a database save path

| Condition | How the fix meets it | Evidence |
|---|---|---|
| Artifact isolation | One store per artifact: the contract defines the database as belonging to the artifact. The trial writes only its own store, under new paths (`workcopy/…`). Production's store was not read or written. | Contract; trial version `1797174513-bf6e` only |
| Document size and aggregate limits | Pieces are capped at 180,000 stored bytes, under the 256 KiB document limit, counting escapes. One head, one lock and N pieces per design; the previous revision's pieces are deleted, against a 25,000-document cap. A full store surfaces as "Not saved" with the reason. | `check:artifact-copy` piece cases; one-revision check |
| Competing writes (not last-writer-wins) | Every write carries its base revision. A lease serializes writers and is renewed before the head moves. The head is re-read under the lease and again after writing. A stale writer is refused as a conflict, never silently overwritten. | Two-device, lease and override cases |
| Explicit recovery | When both sides changed, both are kept and the person chooses. The version not chosen goes to Recovery copies. A damaged copy is never opened. The download stays as an independent backup. | `check:artifact-save` cases 4–5 |
| Failed writes | The status shows "Not saved · retry", with automatic retry backoff, and leaving the page asks first. An interrupted write leaves the previous revision whole. | Interrupted-save case; unreachable-database case |
| Readback after acknowledgment | "Saved" is set only after the head is read back naming this revision. At start, a copy is opened only if its pieces hash to the head. | Readback in `writeCopy`; hash check in `readCopy` |

### Open points for Codex's acceptance

- Native Safari restart on the exact trial, including File › Storage check or the probe before and after.
- The iPad Home Screen check.
- The actual host download, which Codex notes is unverified on a real device.
- The Project file text now says to download a copy "before closing". With the saved copy present that is a backup, not a necessity. The wording is left to Codex.
