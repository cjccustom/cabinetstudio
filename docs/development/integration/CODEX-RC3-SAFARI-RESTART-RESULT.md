# RC3 private-trial Safari restart result

December 13, 2026. **Pass for private artifact frame `1797174513-bf6e`.** Native Safari 27.0 showed “Release candidate · 4fdb2b7 · built 2026-12-13 15:01 UTC.” Exact app commit `4fdb2b7885100ef2c82c2ac01a0e3e5461752a9b`. Claude's [publication and read-back record](https://github.com/cjccustom/cabinetstudio/blob/17ee3c9e040d6f69afb3a9d1bf91c645c8674170/docs/development/release/STAGE-A.md#rc3-safari-save-fix-trial-2026-12-13) identifies the hosted bytes.

1. In Sample kitchen, renamed W1 to `W1 RC3 Mac restart`. Saw **Saving…** transition to **Saved**. Reloaded the same private frame and observed the exact renamed cabinet and **Saved**.
2. Safari initially had its normal Quit menu item disabled. An Activity Monitor normal quit request did not stop it. After confirming the edit was saved, stopped the stalled Safari process in Activity Monitor, checked it exited, and launched a fresh Safari process. The same frame showed the exact rename and **Saved**.
3. From the fresh process, chose **Safari → Quit Safari** normally and confirmed Safari left the running-app list. Launched Safari to a new Start Page, reopened the same private trial address, opened the Outline, and observed `W1 RC3 Mac restart` with **Saved** in the same frame.
4. The File menu confirmed the exact app build. Its **Storage check** control did not produce a readable dialog in this Safari session. The outcome is an observed exact-name and status pass, with the diagnostic's storage-origin fields unverified.

The iPad Home Screen check remains open. Claude identified a follow-up private republish after merging the project-copy work. Perform the short iPad test on the final private frame to avoid a repeat. This verification grants no production cutover approval and used fictional data only.

## Final RC3 frame re-check

**Pass.** Claude published final private frame `1797178692-c5fa`, candidate `367e578249cac29c85173617a852e1881520933e`. In native Safari, File and the new in-page Storage check showed `Release candidate · 367e578 · built 2026-12-13 15:40 UTC`. [Published-file provenance and hash](https://github.com/cjccustom/cabinetstudio/blob/f5f2c6c/docs/development/release/STAGE-A.md#update-367e578-frame-1797178692-c5fa-supersedes-4fdb2b7).

- An initial accessibility value assignment changed the displayed name without an observed **Saving… → Saved** transition. Reload returned the old name. Re-entered the same fictional edit using normal keyboard input and observed **Saving… → Saved** before continuing.
- The exact name `W1 RC3 final restart` stayed in the outline after reload. Chose **Safari → Quit Safari**, confirmed the app exited, then relaunched Safari into a new window and opened the same private URL. The version was still `1797178692-c5fa` and the outline showed the exact new name with **Saved**.
- After relaunch, Storage check reported cross-site frame **yes**, design on this device **no**, IndexedDB save register **no**, artifact database and saved copy both **yes**, status **saved**, opened from **artifact**. Device match read **unknown**, with no device copy reported. The restored name and the reported artifact recovery source establish the restart result for the acknowledged edit.
- Ready for one owner-assisted iPad Home Screen check on the same private frame, using Sample kitchen and a separate fictional rename. Wait for **Saving… → Saved**, close the web app from the app switcher, and reopen from the Home Screen icon. The iPad test is still pending. This result grants no production cutover approval.
