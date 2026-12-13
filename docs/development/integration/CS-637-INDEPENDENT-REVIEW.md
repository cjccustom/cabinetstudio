# CS-637 construction and browser release review

December 12–13, 2026. Isolated worktree `Cabinet-Studio-CS637`, branch `review/cs-637-construction`, based on Claude’s Stage A preparation `9453bd14f487cd6723350172c02417f31fbf27ee`. Application baseline was identical to RC2 `ef612d10dcce4ca37cef81319038d831fabe1147`. Construction correction `1580dc5005eac02f451fdd411583fd70da18f8da`. No production, commercial record, issued job or mobile app was modified.

## Construction findings and corrected sections

Reveal is the vertical distance **from the underside of the case top to the bottom edge of the face-frame top rail**. The minimum is 1/2 inch. Case thickness is measured separately from the outside surface to the underside. The outside-to-rail distance is the sum of actual thickness and inside reveal. The corrected shop section dimensions those generated part edges directly.

| Rail | Actual top | Inside reveal from parts | Exterior surface to rail bottom | Case relationship |
| --- | ---: | ---: | ---: | --- |
| 1-1/2 in normal | 3/4 in | 3/4 in | 1-1/2 in | Flush. Rabbets preserve the crown-nailer attachment. |
| 1-1/2 in normal | 23/32 in | 25/32 in | 1-1/2 in | Flush. Uses the actual stock. |
| 6 in extended | 3/4 in | 1/2 in | 1-1/4 in | Dropped. Hidden sides and backs stop at the case top. |
| 6 in extended | 23/32 in | 1/2 in | 1-7/32 in | Dropped by the extra 1/32 in. Exposed side remains full height with a dado. |

- The existing straight-case `caseTopUnder()` formulas measure the correct inside reveal for valid settings. The normal formula maintains the face-frame and exterior-top flush line. The extended formula places the top underside a specified lap above the rail's bottom edge. Those valid cases required no change to the top geometry. The earlier illustration was not available to trace. The RC2 shop section had no dedicated edge-to-edge reveal dimension, and its settings did not enforce the minimum.
- Explicit manufacturing checks refuse a flush rail narrower than actual stock plus 1/2 inch, an under-minimum extended setting, and an extended configuration that cannot leave the case dropped. Values stay visible in the design for correction. Checks block release, orders, CNC and the parts-list CSV button. The section marks an under-minimum result “DO NOT CUT.” An older project with no lap uses 1/2 inch. An explicitly saved low value remains visible and blocked. Frameless cases and base stretchers are outside the rule. A face-frame base with a solid top was checked under the existing flush construction.
- RC2 dropped the top of an extended L-corner without shortening its hidden side or backs. The correction keeps the exposed end full height and brings hidden ends and both backs to the dropped top. Handed tests confirm the side selection. The existing corner path still lacks automated side machining and individual side layouts. Use its part dimensions and assembly notes for shop review. Sloped-top parts use a separate geometry path and were outside this horizontal-top verification.
- Straight-case CNC generation had read mixed rabbet/dado notes as a single joint category. The top pocket is now identified from each side’s actual top edge. The normal or hidden top-edge pocket is a rabbet. The full-height exposed side pocket is a dado. The focused tests checked their elevations and depths. No front-to-back dimensions were changed.
- Four side sections were exported as SVGs in a standalone HTML document from the app's actual top, rail and side boxes and verified visually in Safari. The application also generated a fictional shop set with the dimensioned section and parts and assembly sheets. Generate both with `npm run check:top-rail -- <output-directory>`.

### Manufacturing evidence

The focused fixtures measured physical box coordinates and cross-checked the generated cabinet section, both side-joint heights, assembly legend, cut list, and parts CSV. The 3D model and elevation consumers use the same generated parts. Safari observations covered the rendered sample in 3D and the RC2 Plan view. Geometry-specific 3D checks used the part boxes rather than measuring a screen image.

For the fictional 15-3/4-inch case with a 3/4-inch frame and 5/8-inch back rabbet, top, bottom, structural fixed shelf and divider depths measured 14-3/8 inches from the back shoulder to the box front. An in-row fixed shelf and adjustable shelves retain the existing shelf setback. No issued job was reopened, recut, or measured for this check. The historical Job P 1/16-inch field gap in CS-637(A) remains open pending the sides’ as-cut depths and front-edge/joint seating measurements. Where a shop discrepancy was specific to a physically built cabinet, agreement among generated outputs alone cannot settle it.

In both extended corner fixtures the hidden side and both backs shortened by 4-3/4 inches. The exposed side, top, bottom and shelves retained their dimensions. The synthetic estimate and internal cost were unchanged, and both layouts still used one 3/4-inch and one 1/2-inch sheet with zero unplaced parts. All ten standard benchmark estimates matched RC2, including the stored numeric totals, and their sheet layouts, cut-list, materials and labor outputs matched. Other real cut plans may nest differently after the authorized corner size correction.

| Command or check | Result |
| --- | --- |
| `npm run check:top-rail` | 9/9 grouped assertions. Four stock/rail section combinations, legacy and per-cabinet values, lower/upper bounds, left/right corners, frameless and base exclusions, drawing, assembly, CSV, and CNC consistency. |
| `npm test`; `npm run build:preview` | Model suite and TypeScript/single-file build passed. Corrected preview SHA-256 `d3dd49cc5cfbdd2e2dc6bf14076da72b299f562ca5f8f7dcbdaf821376322ddb`. |
| Drawing, construction, costs, release | 45/45, 56/56, 43/43, 41/41. |
| Compatibility | Nine comparisons across main, RC1 and RC2. Five fictional projects per comparison. Upgrade, rollback and forward replay preserved expected fields and outputs. |
| Exchange and fictional workflow | 188/188 and 15/15. |
| Bookkeeping, expense review, owner session | 193/193, 40/40 and 31/31 with local fixtures. |
| Browser interaction | Native Safari showed live production and the exact private trial, and selected W1 in RC2’s local Plan view and exposed its dimensions in the inspector. Prior independent RC2 verification covers coordinated saves, interrupts, reload and three MacBook sizes. The corrected app’s disabled CSV control was checked in code and its blocking inputs verified by the focused suite. A new end-to-end Safari run for that control did not produce evidence. |

## Browser production and parity

| Item | Verified state |
| --- | --- |
| Live browser | Signed-in Safari showed the private production artifact frame version `1795830276-4571` and the older workspace. Claude’s read-only rollback capture ties this same frame version to application build `4037a475a52bff975886dd9e2cfd0911d2a199a5` and SHA-256 `c02a90d94d7c56afa58f3e99013d65ae6a9d099db36482c973eba9db4ee9e3a0`. The non-session frame request returned HTTP 403, so this review verified the actual version and UI through the signed-in browser and used Claude’s captured file for byte provenance. |
| Production source | `main` `1f2f6b1e3c43ae0f7d1a85c3170fd977ea609448` has identical `src/` and Vite build inputs to the captured source. The live target is the existing private Claude artifact. GitHub had no deployment records for it. |
| Most recent verified release candidate | RC2 `ef612d10dcce4ca37cef81319038d831fabe1147` on `release/desktop-rc2`. Signed-in Safari opened separate Stage A frame `1797111037-d947` and showed the redesigned workspace plus the “On this device” status. The published private file’s recorded SHA-256 is `072f048a2ed1e0b1b8d1e11cec9c9de0d7f8363da1518fff09fc694c041aa26f`. |
| Workspace and integration branches | `sprint/ui-workspace` `a849fb441d216850683878547ea619c5bf7760a3`. `integration/w9` `e48a857eec13393c1cc781aa0d0d3226b1be1d9b`. `release/desktop-stage-a` `9453bd14f487cd6723350172c02417f31fbf27ee` adds docs and trial tooling on RC2. |
| Build identification | Both source versions declare package version `0.1.0`. The old application title exposes commit and UTC build minute as a tooltip on the brand. RC2 puts them on the job title. The artifact host exposes its revision in the frame URL. A persistent, easy-to-find app version, SHA, build date and release channel belong in one shared About view that reads the existing Vite build metadata. |

The live artifact showed the old global tab strip, separate view tabs, the on-canvas toolbars and add strip, the old Cabinets/Room/Shop standards sidebar, and the Cabinet/Cut list/Orders inspector tabs. Stage A showed the workspace rail, Project stage tabs, consolidated Add, Orbit, Show and Capture controls, 3D/Plan/Elevation grouping, context-sensitive inspector, Outline/Library, and Focus and dock controls. The redesigned controls leave more of the work surface available. Native Safari screenshots of live production, Stage A and both local source builds were captured in the review session using the fictional sample.

The source comparison and two actual frames establish the cause of the missing UI: the redesign is in RC2 and its separate private trial, while the existing production artifact still serves the earlier build. No service-worker registration was found in either desktop source. The core workspace runs from the same React entry point in plain Safari and inside the artifact. The host can additionally provide the artifact database, download bridge and authorized connector capabilities. That explains platform differences in saving or service availability and does not explain the old production layout. Consultation exchange is a separate default-off feature.

## Handoff to Claude and release status

1. **Manufacturing hold.** The earlier Stage B plan's 1/16-inch override reproduced historical dimensions in RC2. That setting is now explicitly blocked for new manufacturing. Keep the issued legacy drawings and cut list with any job already cut. Do not advise owners to use a low-lap override for newly generated manufacturing outputs. Re-run the proposed release comparison privately, review known extended-corner deltas, and keep the old artifact available for rollback. No existing project needs a forced migration.
2. **Browser hold.** Stage A shows the expected frame and working design UI. Full quit-and-relaunch persistence of an actual fictional edit in that private artifact and iPad Home Screen persistence are still unverified. The local cross-site proxy lost both persistence markers on a Safari restart. Complete actual-host testing and obtain Stage B approval before any replacement. This construction correction is separate from the published Stage A bytes and requires review and a candidate with known provenance.
3. **Field and workflow follow-up.** Keep the CS-637(A) physical gap open and review irregular/sloped or corner-specific machining when those outputs are commissioned. No QuickBooks, customer presentation or consultation production workflow was exercised against real data. The local fictional workflow and corresponding unit coverage passed. Mobile synchronization and the combined portal deployment remain independent of the desktop release.
4. **Build identification.** Improve discoverability through the existing shared build metadata. This branch adds no parallel desktop or browser UI implementation.

## Consolidated candidate follow-up (December 13)

Claude's subsequent checkpoint `3c05196ddb027fe439f55711c18e9fc187c148e9` added the shared build manifest and an earlier annotation in the section height chain. The isolated `review/cs-637-integrated` branch applies this construction correction to that checkpoint at `59b9f521bcda8c1907bbc692669da5d4e5591a67`. It retains one dedicated dimension sourced from the cut parts and retires the duplicate chain annotation. The two follow-up drawing checks now expect one reveal label with the exact independently expected value.

`npm run check:drawings` passed 47/47 and `npm run check:top-rail` passed 9/9 on the consolidated code. `CS_CHANNEL=candidate npm run build:preview` passed. The emitted manifest and the embedded HTML manifest matched and both named this full commit, the candidate channel, the review branch, a clean source tree and build time 2026-12-13 11:20 UTC. The consolidated HTML SHA-256 was `ad9b643d110df032139f3fa77a81c453b49c5958d361bca1d7788f6cc1af3c8d`. Claude's File menu and job tooltip share that manifest. The missing build identification on deployed older artifacts is resolved in the consolidated candidate, pending release. The manifest does not include a separate semantic version. The earlier Stage A bytes do not include the construction correction or the new build manifest. No artifact was updated.
