# Cabinet Studio Mobile: progress log

Newest last. Each entry gives the last safe commit, changed files, tests run and the next action. Desktop progress is kept separately on the desktop branches (`docs/development/PROGRESS.md` there; it isn't on `main`).

## 2026-11-30: M0, architecture and development roadmap

- **Branch:** `mobile/m0-architecture`, from `main` 1f2f6b1.
- **Pushed, merged, deployed:** none. GitHub is restricted and wasn't retried; work is committed locally.
- **Last safe commit:** the M0 docs commit on this branch (the only commit).
- **Changed files:** `docs/mobile/` only (all new):
  - MOBILE-ROADMAP.md, ARCHITECTURE.md, DATA-CONTRACTS.md;
  - ACCEPTANCE-CRITERIA.md, ISSUE-REGISTER.md, CURRENT-SPRINT.md, PROGRESS.md.
- **Tests:**
  - none needed: documentation only, no source changes;
  - checked that `git diff --stat main` lists only `docs/mobile/`;
  - checked that the documents contain no live host, credential or personal address.
- **Not verified:** the RoomPlan multi-room API details (StructureBuilder, Codable CapturedRoom) are taken from Apple's iOS 17 documentation as known. M2 starts with a device spike to confirm them.
- **Owner decisions:**
  - D1 to D10 (MOBILE-ROADMAP.md), above all D1 (keep the Shop Clock bundle id) and D2 (the field-sync service);
  - D10: the M0 message was cut off at "Development boundaries: Work on a dedicated mobile development branch". The earlier boundaries were applied.
- **Next action:** the owner reviews M0. Then M1 (universal foundation and Shop Clock commissioning), which needs a session on the owner's Mac with Xcode.
