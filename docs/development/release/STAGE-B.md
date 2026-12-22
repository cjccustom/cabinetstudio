# Stage B: cutover of the existing artifact to release candidate 3 (requirements; **not done, waits for owner approval**)

**Cutover hold, December 13, 2026.** A fictional edit disappeared after a full Safari quit and relaunch in the actual RC3 trial. Keep the current production artifact in place pending the storage decision, verification and owner approval. See the [independent RC3 verification](../integration/CODEX-RC3-RELEASE-VERIFICATION.md).

**Fix candidate, December 13 (Claude):** `4fdb2b7` keeps the open design in the artifact's database, which survives the browser quitting ([diagnosis and fix](../integration/CLAUDE-RC3-SAFARI-SAVE-FIX.md)). Codex's native Safari quit and relaunch passed on that trial. The current trial is **`367e578`, version `1797178692-c5fa`**, which replaces the browser dialogs Safari hid with in-page ones. **The cutover file is now the production file of the `367e578` pair** (`0fc90b8c…ccc45fa`, STAGE-A.md), not `4fdb2b7` or `4a0bf91`. That holds only after Codex's Safari re-check and the owner's iPad Home Screen check pass on that exact trial.


Stage B updates the **existing** Cabinet Studio artifact, at the same URL, to the retained **RC3** candidate. RC3 is RC2 plus Codex's CS-637 corrections plus the shared build manifest. Its commit, file hash and build identifier are recorded in [STAGE-A.md](STAGE-A.md) (RC3 trial) when it is built. The earlier RC2 candidate (`ef612d1`, SHA-256 `072f048a…aa26f`) is superseded for cutover. It remains a rollback checkpoint (`checkpoint/desktop-rc2-accepted`) with its file kept privately.

Because the URL is kept, the shop database and each device's storage carry forward ([DESKTOP-RC2.md](DESKTOP-RC2.md)). Nothing below has been done to the existing artifact. Desktop and browser only: separate from mobile commissioning and the combined portal deployment. The standing process is in [RELEASE-PROCESS.md](RELEASE-PROCESS.md).

## Entry conditions

1. **Codex's results on the exact RC3 trial** ([handoff](../integration/CODEX-HANDOFF-CONSOLIDATION.md)):
   - a fictional edit survives a reload and a **full Safari quit and relaunch** in the real artifact frame;
   - candidate review.

   Each is a pass, or a fail judged not to block. The MacBook and Safari results from RC2 carry over where the change doesn't touch them.
2. **Stage A trial:** no blocking finding from the owner's use of it.
3. **iPad Home Screen:** a fictional edit survives closing and reopening from the Home Screen. This needs the shop's iPad (owner or Codex).
4. **Owner approval of Stage B** itself.

## Backups (all before the update)

| What | How | Who |
|---|---|---|
| The production page file, for rollback | Read the artifact's published `index.html` (read-only) and keep it privately with its SHA-256. Captured 2026-12-12: version `1795830276-4571`, 4,436,151 bytes, SHA-256 `c02a90d94d7c56afa58f3e99013d65ae6a9d099db36482c973eba9db4ee9e3a0`, built at 4037a47 (source identical to `main` 1f2f6b1). Re-check on cutover day that the version is unchanged. | Claude |
| Every job design in Dropbox | `bash scripts/stage-a/run.sh backup <dir> <backup dir>` on fresh read-only copies of every `Cabinet Studio design*.json`. The archive and manifest go to a private location; the hashes are re-checked. Re-run on cutover day. | Claude |
| Production and RC2 against RC3 on those designs | `run.sh compare` against production and against `ef612d1`: 0 unexplained differences required. The extended-rail differences are labelled. | Claude |
| Shop database (jobs, clock entries, prices, saved cabinets, templates, purchases and the rest) | In the production app, **Back up shop data** (one click; it downloads a `cabinet-studio-shop-backup` file to the owner's computer). Or, with the owner's approval, Claude reads the database read-only and saves the same content privately. Never in this repository. | Owner (one click) or Claude with approval |
| The design open on each device | Unsaved designs only: Project file › Copy, or save to Dropbox. The status bar shows *Saved to Dropbox*. | Owner (only if a design isn't saved) |

## Manufacturing safeguards (CS-637, Codex's review)

- **The rule:** the top rail's bottom edge is at least 1/2" below the **underside** of the case top. RC3 enforces this.
  - **What it blocks:** a flush rail narrower than actual stock plus 1/2"; an extended rail with a lap under 1/2"; an extended rail that can't leave the case dropped.
  - **Where it blocks:** design release, orders, CNC and the parts-list CSV.
  - **On the drawing:** the section marks such a case "DO NOT CUT".
- **The historical 1/16" overlap is never used to make new fabrication output.**
  - RC2's earlier advice (set the Top rail lap to 1/16" to reproduce production) is **withdrawn**. RC3 blocks that value for manufacturing.
  - A project that already saved a low value shows it and is blocked until it is corrected.
  - Projects with no saved value use 1/2".
- **Corner cabinets:** under an extended rail, the hidden side and both backs now stop at the dropped top. RC2 left them full height. None of the 19 current designs has a corner cabinet, so no real project changes for this.

## Projects affected by the extended-rail rule

The list of jobs is kept privately, never in this repository. The 2026-12-13 comparison found:

- three design files, from two jobs, change against production;
- no design changes against RC2;
- none is blocked by the new checks.

| Project state | What to do at cutover |
|---|---|
| **Fully fabricated** (all parts cut) | Keep the drawings and cut list **as issued**. The production cut list is preserved in that job's Dropbox folder. Don't regenerate or reissue its manufacturing documents from RC3. |
| **Partly fabricated** (some parts cut, more to cut) | **Flag the job for review before any revised drawing or cut list is issued.** The owner decides, part by part, whether remaining parts follow the issued sizes or the RC3 rule. Remaining parts must not be generated at a 1/16" lap. Recut or adjust them by hand from the issued list if they must match parts already cut. |
| **Not yet cut** | Takes the RC3 rule as generated. |

**Confirmed by the owner, 2026-12-13:**
- The in-fabrication job is **fully fabricated** and partly installed. Its issued drawings and cut list stand as issued; nothing is regenerated from RC3. Any site fix is made from the issued list.
- The other affected job was **not sold**, so no manufacturing documents exist for it. If it is revived, its design takes the RC3 rule as generated.

No affected job is partly fabricated, so no review hold is needed at cutover.

## The update (approval)

1. **Two files from one commit.** `run.sh pair` built them together from the RC3 commit:
   - the **candidate** (channel *Release candidate*), published to the trial and reviewed by Codex;
   - the **production file** (channel *Production release*).

   The script proves the two are byte-identical except for the build manifest (channel and build time). The hashes of both are recorded in STAGE-A.md.
2. Before publishing, re-check the production file's SHA-256 against the recorded value. Then publish it to the **existing artifact URL**, leaving its capability declaration unchanged. Omitting `capabilities` on a republish carries production's declaration forward: Dropbox, CJC Portal, Gemini, database and downloads.
3. Do not rebuild at cutover. A new build would have a new hash and no review.

## Checks after the update

| Check | How | Who |
|---|---|---|
| The published file is the production file | Read the artifact's `index.html` back. The host serves it inside its page wrapper, so find the production file verbatim inside it: its SHA-256 must equal the recorded production-file hash of the accepted pair (`a6f86c51…731` for `4fdb2b7`; the `4a0bf91` file `8c1df8d4…6519` is withdrawn). Its `#cabinet-studio-build` shows channel `production` and the RC3 commit. | Claude |
| It starts, and every job opens | `run.sh smoke <designs>` on the production file, then open one job in the live artifact. The File menu reads "Production release · <commit>". | Claude |
| Manufacturing holds | No affected job's outputs are reissued until its fabrication state is confirmed (above). | Owner — **confirmed 2026-12-13** |
| Real devices | On the office computer and the iPad, open one job and confirm its estimate. The status bar shows **Saved** (the artifact's copy) and, for a client job, **Saved to Dropbox**. It never shows *Not saved* or *Saving paused*. | Owner (two short checks) |

## Rollback (if needed)

Two rollback points are kept:

1. **Production as it is today** (first choice). Republish the captured production file to the same URL, again without `capabilities`, and re-check its SHA-256 (`c02a90d9…e3a0`).
   - Projects saved by RC2 and RC3 open in production with the same estimate, parts, hardware, checks and release status (`check:compat`).
   - The one caveat, `costAck` on rewritten jobs, is in DESKTOP-RC2.md.
   - Production has neither the CS-637 rule nor its blocks. Don't issue manufacturing output from it for jobs with extended rails while rolled back.
   - Neither rollback build has the artifact's saved copy, so in Safari a design is again kept only until the browser quits. Save client designs to Dropbox while rolled back. Copies already in the database (`workcopy/…`) are left in place and are opened again if the fix is reinstated.
2. **The accepted RC2 checkpoint** (`ef612d1`, file `072f048a…aa26f`, kept privately). It has the new workspace without Codex's corrections. Use it only if RC3 itself is at fault and the old interface is unwanted. The same manufacturing caution applies, because RC2 doesn't block the 1/16" lap.

## Stage B done: 2026-12-22

The owner approved Stage B on 2026-12-22, after Codex's exact-frame restart pass (`2ceb7ca`) and the owner's iPad Home Screen check on the same trial frame.

**Backups (before the update):**
- Production page file read back read-only: version `1795830276-4571`, 4,436,151 bytes, SHA-256 `c02a90d9…e3a0`, the same as the 2026-12-12 capture. Kept privately; it is also still in the artifact's version history.
- Every job design in Dropbox: 20 files, one more than on 2026-12-13. Each download matched Dropbox's content hash. `run.sh backup`: archive re-read and every hash matches. Kept privately.
- `run.sh compare` on the 20 designs:
  - against production (`1f2f6b1`): 17 identical, 3 differ only by the approved CS-637B rule, 0 unexplained. These are the same jobs as on 2026-12-13;
  - against RC2 (`ef612d1`): 20 identical.
- Shop database: **not backed up before the update** (missed). Publishing a page file doesn't change the database, so the owner takes **Back up shop data** in the updated app now; it holds the same data.

**The update:**
- Published file: the production file of the `367e578` pair, not rebuilt. It was recovered from the reviewed candidate on the trial by setting the channel to production; its SHA-256 equals the recorded `0fc90b8c…45fa` before publishing.
- `run.sh smoke` on that exact file with the 20 designs: passed.
- Published to the existing artifact without `capabilities`; the declaration carried forward. New version `1797963289-abbe`.
- Read-back: the production file is verbatim inside the 546-byte wrapper, SHA-256 `0fc90b8c…45fa`. The build manifest reads `production`, `367e578`, built 2026-12-13 15:40 UTC, `dirty: false`.

**Owner, 2026-12-22:** **Back up shop data** saved in the updated app (Shop › Job & clock › All jobs), and the real-device checks passed. ~~Still to do: the real-device checks in the table above (office computer and iPad: open one job, confirm its estimate, status **Saved**). Rollback point 1 is the captured production file.~~ **Stage B is complete.**
