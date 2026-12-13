# RC3 private-trial Safari restart result

December 13, 2026. **Pass for private artifact frame `1797174513-bf6e`.** Native Safari 27.0 showed “Release candidate · 4fdb2b7 · built 2026-12-13 15:01 UTC.” Exact app commit `4fdb2b7885100ef2c82c2ac01a0e3e5461752a9b`. Claude's [publication and read-back record](https://github.com/cjccustom/cabinetstudio/blob/17ee3c9e040d6f69afb3a9d1bf91c645c8674170/docs/development/release/STAGE-A.md#rc3-safari-save-fix-trial-2026-12-13) identifies the hosted bytes.

1. In Sample kitchen, renamed W1 to `W1 RC3 Mac restart`. Saw **Saving…** transition to **Saved**. Reloaded the same private frame and observed the exact renamed cabinet and **Saved**.
2. Safari initially had its normal Quit menu item disabled. An Activity Monitor normal quit request did not stop it. After confirming the edit was saved, stopped the stalled Safari process in Activity Monitor, checked it exited, and launched a fresh Safari process. The same frame showed the exact rename and **Saved**.
3. From the fresh process, chose **Safari → Quit Safari** normally and confirmed Safari left the running-app list. Launched Safari to a new Start Page, reopened the same private trial address, opened the Outline, and observed `W1 RC3 Mac restart` with **Saved** in the same frame.
4. The File menu confirmed the exact app build. Its **Storage check** control did not produce a readable dialog in this Safari session. The outcome is an observed exact-name and status pass, with the diagnostic's storage-origin fields unverified.

The iPad Home Screen check remains open. Claude identified a follow-up private republish after merging the project-copy work. Perform the short iPad test on the final private frame to avoid a repeat. This verification grants no production cutover approval and used fictional data only.
