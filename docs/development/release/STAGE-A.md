# Stage A: private desktop trial (published 2026-12-12)

**Status:** the owner accepted this preparation at `dea7a83`. **Published 2026-12-12** as a new private artifact, version `1797111037-d947`, from the retained file: its SHA-256 is unchanged (`072f048a…aa26f`). The link is shared privately, not recorded here. The existing artifact, its storage, its shop database and its projects were not touched.

The trial's grants are deliberately narrower than production's:
- its own empty shop database;
- downloads;
- Dropbox **read-only** (list, open, download), so the trial can open live jobs but can't write over them;
- Gemini rendering;
- **no CJC Portal**, so no portal or financial actions can come from the trial.

The Gemini integration is the same code as production, but no call was made from this session.

## What would be published

- **Build:** desktop RC2 at `ef612d1`, provisionally accepted by the owner on 2026-12-12.
  - Kept on branch `checkpoint/desktop-rc2-accepted`; local tag `desktop-rc2` (the git proxy refuses tag pushes).
  - This branch (`release/desktop-stage-a`) adds scripts and docs only.
- **File:** `dist-preview/index.html` built at `ef612d1` and kept privately as the Stage A candidate.
  - 4,837,999 bytes, SHA-256 `072f048a2ed1e0b1b8d1e11cec9c9de0d7f8363da1518fff09fc694c041aa26f`.
  - The build embeds its build minute, so a rebuild has a different hash. Publish the kept file, and keep it for rollback.
- **Where:** a **new private artifact**. A separate artifact has its own storage and its own empty shop database, so the trial cannot touch the live app's projects, clock, prices or saved cabinets ([DESKTOP-RC2.md](DESKTOP-RC2.md)).

## Done automatically before asking (2026-12-12)

| Step | Command | Result |
|---|---|---|
| Change-scoped regression | `bash scripts/stage-a/run.sh verify` | No application change since the accepted checkpoint, so the accepted suites were not repeated. Build made, then smoke-tested. |
| Real-project comparison | `run.sh compare` | All 19 job designs saved in the shop's Dropbox, read only and kept outside the repository. Each was compared between production `main` (1f2f6b1) and RC2 on estimate, every part, hardware, design checks and release status. **16 identical; 3 differ only by the approved CS-637(B) rule (see below); 0 unexplained.** |
| Backup preparation | `run.sh backup` | The same 19 designs were archived privately with a manifest (bytes, SHA-256, cabinets, estimate as RC2 computes it). The archive was re-read and every hash matches. |
| Smoke check of the exact file | `run.sh smoke` | Each of the 19 designs and an empty start were opened in the kept candidate file. No page errors, and the layout check finished for every one. |

**About the 3 differences.** Production `main` predates CS-637(B), which the owner approved in d15b6c5.
- In production, a wall or tall case under a top rail over 2" stops 1/16" below the rail.
- In RC2, the rail laps the case top by `topRailLap` (default 1/2"), so the hidden sides and the back are 7/16" longer.
- On those jobs, the estimate, hardware, checks and release status are identical; only those part lengths differ.
- **Owner note:** once RC2 replaces production (Stage B), cut lists for such cases follow the approved rule. A job already cut from a production cut list keeps its old sizes.

## For the owner to approve

1. **Publish the kept candidate file as a new private artifact (Stage A).** The existing artifact is not replaced or changed.
2. Then, in the trial:
   - open a few live jobs from Dropbox (Clients › open) and compare the estimate and cut list with the current app; the automated comparison above predicts the result;
   - use the trial for design only. Clock, prices and saved cabinets stay in the current app until Stage B.

## Still open before Stage B (not before Stage A)

- **Safari, MacBook and the artifact frame in Safari:** with Codex ([handoff](../integration/CODEX-HANDOFF-STAGE-A.md)). The Stage A artifact is where the artifact-frame check is done, safely apart from the live app.
- **Shop database export,** with the owner's approval (DESKTOP-RC2.md, Backups).
- **Owner approval of Stage B,** updating the existing artifact.

Stage B requirements: [STAGE-B.md](STAGE-B.md).

Not part of this release: the combined portal deployment, mobile commissioning, and the consultation exchange (off by default).
