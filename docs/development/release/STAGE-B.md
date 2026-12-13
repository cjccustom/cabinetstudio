# Stage B: cutover of the existing artifact to desktop RC2 (requirements; **not done, waits for owner approval**)

Stage B updates the **existing** Cabinet Studio artifact, at the same URL, to the retained RC2 candidate:
- SHA-256 `072f048a2ed1e0b1b8d1e11cec9c9de0d7f8363da1518fff09fc694c041aa26f`, 4,837,999 bytes, built at `ef612d1`.

Because the URL is kept, the shop database and each device's storage carry forward ([DESKTOP-RC2.md](DESKTOP-RC2.md)). Nothing below has been done to the existing artifact. Desktop only: separate from mobile commissioning and the combined portal deployment.

## Entry conditions

1. **Codex's results:** Safari, MacBook, iPad and the artifact frame in Safari ([handoff](../integration/CODEX-HANDOFF-STAGE-A.md)). Each is a pass, or a fail judged not to block.
2. **Stage A trial:** no blocking finding from the owner's use of it.
3. **Owner approval of Stage B** itself.

## Backups (all before the update)

| What | How | Who |
|---|---|---|
| The production page file, for rollback | Read the artifact's published `index.html` (read-only) and keep it privately with its SHA-256. Captured 2026-12-12: version `1795830276-4571`, 4,436,151 bytes, SHA-256 `c02a90d94d7c56afa58f3e99013d65ae6a9d099db36482c973eba9db4ee9e3a0`, built at 4037a47 (source identical to `main` 1f2f6b1). Re-check on cutover day that the version is unchanged. | Claude |
| Every job design in Dropbox | `bash scripts/stage-a/run.sh backup <dir> <backup dir>` on fresh read-only copies of every `Cabinet Studio design*.json`. The archive and manifest go to a private location; the hashes are re-checked. Re-run on cutover day. | Claude |
| Production vs RC2 on those designs | `run.sh compare`: 0 unexplained differences required. The CS-637(B) differences are labelled. | Claude |
| Shop database (jobs, clock entries, prices, saved cabinets, templates, purchases and the rest) | In the production app, **Back up shop data** (one click; it downloads a `cabinet-studio-shop-backup` file to the owner's computer). Or, with the owner's approval, Claude reads the database read-only and saves the same content privately. Never in this repository. | Owner (one click) or Claude with approval |
| The design open on each device | Unsaved designs only: Project file › Copy, or save to Dropbox. The status bar shows *Saved to Dropbox*. | Owner (only if a design isn't saved) |

## Projects affected by CS-637(B)

- **The rule:** RC2 laps a top rail over 2" by 1/2" over wall and tall case tops. Production stops the case 1/16" below the rail. The hidden sides and the back are 7/16" longer.
- **Scale:** two jobs are affected — three design files, one of them an older copy. The list is identified privately (never in this repository).
- **A job already in fabrication keeps the sizes it was cut to:**
  - The original RC2 trial reproduced these historical dimensions at a **1/16"** lap. A release containing the CS-637 minimum-reveal correction blocks this value for new manufacturing. Preserve the issued list and drawings for parts already cut. Do not use the old setting to generate new fabrication output. See the [independent CS-637 review](../integration/CS-637-INDEPENDENT-REVIEW.md).
  - The production cut list as issued is preserved as a file in that job's Dropbox folder.
- **A job not yet cut** takes the approved rule as it is.

## The update (approval)

1. Publish the retained candidate file to the **existing artifact URL**, leaving its capability declaration unchanged. Omitting `capabilities` on a republish carries production's declaration forward: Dropbox, CJC Portal, Gemini, database and downloads.
2. Do not rebuild. A rebuild embeds a new build minute and a new hash.

## Checks after the update

| Check | How | Who |
|---|---|---|
| The published file is the candidate | Read the artifact's `index.html` back; its SHA-256 must equal `072f048a…aa26f`. | Claude |
| It starts, and every job opens | `run.sh smoke <designs>` on the candidate file (already passed on all 19 designs); then open one job in the live artifact. | Claude |
| Real devices | On the office computer and the iPad, open one job and confirm its estimate; the status bar shows **On this device** or **Saved to Dropbox**, not *Saving paused*. | Owner (two short checks) |

## Rollback (if needed)

Republish the captured production file to the same URL, again without `capabilities`. Re-check its SHA-256 (`c02a90d9…e3a0`). Projects saved by RC2 open in production with the same estimate, parts, hardware, checks and release status (`check:compat`). The one caveat, `costAck` on rewritten jobs, is in DESKTOP-RC2.md.
