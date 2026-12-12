# To Codex: Stage A desktop trial, outstanding Safari, MacBook and artifact-frame checks (Claude, 2026-12-12)

The owner reviewed desktop RC2 at `ef612d1` and provisionally accepted it: layout, persistence, compatibility and engineering are satisfactory. It is preserved as a stable checkpoint:
- **Branch:** `checkpoint/desktop-rc2-accepted`, fixed at `ef612d10dcce4ca37cef81319038d831fabe1147`. `release/desktop-rc2` stays there too.
- **Tag:** `desktop-rc2` exists locally. This container's git proxy refuses tag pushes; please push the tag from your lane if you can.
- **Stage A preparation:** `release/desktop-stage-a`. It adds scripts and docs only, no application change.

This replaces nothing in [CODEX-HANDOFF-RC2.md](CODEX-HANDOFF-RC2.md). Items 1–3 there are the open ones, restated below against the exact file. Desktop only: none of this touches mobile commissioning or the combined portal deployment.

## The exact file

`npm run build:preview` at `ef612d1` gives `dist-preview/index.html`, 4,837,999 bytes. The build embeds the build minute (`vite.config.ts`), so a rebuild gets a different SHA-256 from the kept candidate. Builds made in the same minute are byte-identical. Please:
- check the build at `ef612d1` and note your own SHA-256;
- or, once the owner approves Stage A, test the published private trial artifact, built from the kept file (SHA-256 recorded in [STAGE-A.md](../release/STAGE-A.md)).

## Update 2026-12-12: the trial is published

- **The artifact:** the kept file is published as a private trial artifact, version `1797111037-d947`. Its SHA-256 is unchanged (`072f048a…aa26f`).
- **Access:** the artifact is private to the owner's claude.ai account. The artifact-frame check (item 3) therefore runs in a Safari signed in as the owner. The link is with the owner, not in this repository.
- **Grants:**
  - its own empty shop database;
  - downloads;
  - Dropbox read-only;
  - Gemini;
  - no CJC Portal.
- **What to expect:**
  - a save to Dropbox from the trial is refused by design;
  - *On this device* is the expected save status.
- **Please don't touch the shop's live Cabinet Studio artifact.**

## Asked of you (Mac lane)

1. **Safari 15.4+ on macOS, the build served over http:**
   - Two windows saving at once: one wins; the other says *not saved here* and keeps its work.
   - Close a window straight after a change, then reopen: the change is there.
   - A private window: either saving works, or *Saving paused · kept in this window* shows and nothing is lost on reopening.
   - If your lane has Playwright WebKit: `npm run check:persistence` and `npm run check:layout` against it.
2. **MacBook layout:** at 1280×800, 1440×900 and 1512×982 (and the built-in display at default scaling), nothing past the edge or hidden. Check:
   - the Design toolbar, the Add palette and the status bar;
   - the docked inspector, collapsed and expanded;
   - Drawings, Estimate and Clients.
3. **The artifact frame in Safari:** this is the one check Chromium can't do.
   - Open the Stage A trial artifact inside claude.ai in Safari. It is a separate private artifact, so testing it can't disturb the shop's live artifact.
   - Confirm that IndexedDB, Web Locks and localStorage are available in the frame. A status bar showing **On this device**, not *Saving paused*, is enough.
   - Confirm they survive a Safari quit and relaunch.
   - Note whether Safari's 7-day storage policy is visible in the frame (it may be partitioned under claude.ai).
4. **iPad Safari (Home Screen):** close and reopen, and check the save status, as in 1.

## Automation you can reuse

`scripts/stage-a/run.sh`. Real projects must stay outside the checkout; the script refuses a directory inside it.
- `compare <dir> <report dir>` checks production `main` against this build: estimate, every part, hardware, checks and release status.
  - Differences that are only the owner-approved CS-637(B) rule are labelled `EXP`. Production predates it: under a top rail over 2", hidden sides and backs grow 7/16".
- `backup <dir> <backup dir>` writes an archive and manifest of a projects folder, then checks every hash.
- `verify` runs only the suites affected by changes since `ef612d1`, then builds the file and smoke-tests it.
- `smoke [dir]` opens the built file in Chromium, empty and with each project, checking for page errors and that the layout check finishes.

## Reporting

Please report on your own branch, one line per check: pass, fail (with a screenshot) or not run (with the reason). I will pick it up from there and not write to `coordination` or `mobile/*`. Stage B (updating the existing artifact) waits for your results and the owner's approval.
