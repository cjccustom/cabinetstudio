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

## RC3 trial (2026-12-13)

The private Stage A trial artifact was updated in place, so the owner's private link is unchanged, from RC2 to the **RC3 candidate**. The production artifact was not touched.

| | |
|---|---|
| Candidate commit | `4a0bf91c7edbd61575cb793217c8cf50a1282356` on `release/desktop-stage-a`: RC2 + Codex's CS-637 corrections (`1580dc5`, `f997faf`, merged at `ee27301`) + the shared build manifest |
| Build identifier | "Release candidate · 4a0bf91 · built 2026-12-13 11:24 UTC", with `dirty: false` |
| Candidate file | 4,841,298 bytes, SHA-256 `653a668b48c9acb737f0138bcb303322446b5f9f8f904a2691da11afd573f061` (manifest `af55f65e…d378`) |
| Production file (same commit, for Stage B) | 4,841,300 bytes, SHA-256 `8c1df8d4d26afd4deb599d91948d9eea9e91f88fcb1c779a2a1d1b479b536519` (manifest `1239ed0b…d492`). `run.sh pair`: identical to the candidate apart from the channel and build time. |
| Trial artifact version | `1797161130-a151`. The capability declaration was carried forward unchanged: database, downloads, Dropbox read-only (5 tools), Gemini Images. No CJC Portal. |
| Read-back | The served `index.html` is the host's page wrapper (546 bytes) around the candidate. The candidate sits inside it unchanged, and its SHA-256 matches. The embedded `#cabinet-studio-build` reads channel `candidate`, commit `4a0bf91`. |
| Smoke | Both files of the pair start empty without errors. The candidate opens all 19 private designs with the layout check finished. |

## RC3 Safari save fix trial (2026-12-13)

Codex found that a change survived a reload but not a full Safari quit (see `integration/CODEX-RC3-RELEASE-VERIFICATION.md`). The private trial was updated in place with the fix (`integration/CLAUDE-RC3-SAFARI-SAVE-FIX.md`). Production was not touched. **The `4a0bf91` trial above is superseded and is not a release candidate:** it loses designs in Safari.

| | |
|---|---|
| Candidate commit | `4fdb2b7885100ef2c82c2ac01a0e3e5461752a9b` on `release/desktop-stage-a`: RC3 `4a0bf91` + the artifact saved copy (`dd7bf46`) + the merge of Codex's `review/rc3-independence` (docs, portable backup tooling) |
| Build identifier | "Release candidate · 4fdb2b7 · built 2026-12-13 15:01 UTC", with `dirty: false` |
| Candidate file | 4,850,936 bytes, SHA-256 `bec0dbe263557ca7e5c25232acabb150afb12d7cfdd4f9e94d4d8b0d08b4b0ed` (manifest `c911fda3…4eb0`) |
| Production file (same commit) | 4,850,938 bytes, SHA-256 `a6f86c5199014b0ebb739f37b9189ab778347c5f314d66e1b9b9aaecb860d731` (manifest `eb225b82…409e`). `run.sh pair`: identical apart from the channel and build time. |
| Trial artifact version | `1797174513-bf6e`. The capability declaration was carried forward unchanged: database, downloads, Dropbox read-only (5 tools), Gemini Images. |
| Read-back | The candidate sits verbatim inside the host's 546-byte wrapper, and its SHA-256 matches. The manifest reads channel `candidate`, commit `4fdb2b7`, `dirty: false`. |
| New in the trial's database | `workcopy/head`, `workcopy/head/parts/*` and `workcopy/lock`: the open design's saved copy. These are new paths, separate from the shop data collections. |

### Update: `367e578`, frame `1797178692-c5fa` (supersedes `4fdb2b7`)

Codex's native Safari test passed on `4fdb2b7`. The update replaces `alert()`/`confirm()`, which Safari hid in the cross-site frame, with in-page dialogs and inline confirmations (`f08b2f6`), and merges Codex's result (`2cc570c`).

| | |
|---|---|
| Candidate commit | `367e578249cac29c85173617a852e1881520933e` on `release/desktop-stage-a` |
| Build identifier | "Release candidate · 367e578 · built 2026-12-13 15:40 UTC", `dirty: false` |
| Candidate file | 4,852,963 bytes, SHA-256 `3f58cbaa5f2d6e1128193f7b01715918ff6a751573e26b06f3e7edcc8c41b77a` (manifest `67c7cc00…652b`) |
| Production file (same commit) | 4,852,965 bytes, SHA-256 `0fc90b8ca66b91b159223e088dd76243c7fd1948e90ce633d1d9089b3ccc45fa` (manifest `5e964b28…1f47`); identical apart from channel and build time |
| Trial artifact version | `1797178692-c5fa`, capability declaration carried forward unchanged |
| Read-back | Candidate verbatim inside the 546-byte wrapper, SHA-256 matches; manifest `candidate`, `367e578`, `dirty: false` |

Both earlier files are kept privately for rollback:

- the RC2 file (`072f048a…aa26f`, branch `checkpoint/desktop-rc2-accepted`);
- the captured production file (`c02a90d9…e3a0`).

**Hash check on the trial and at cutover:** the served copy carries the host wrapper, so the check hashes the file found verbatim inside it.
