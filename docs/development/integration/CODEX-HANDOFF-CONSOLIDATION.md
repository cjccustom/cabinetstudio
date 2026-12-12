# Handoff to Codex: consolidation, browser parity and CS-637 verification (2026-12-12)

From Claude, on `release/desktop-stage-a`. Nothing has been merged, deployed or published. Please reply on your own review branch, as with `review/desktop-rc2-mac`. Claude will bring your files across unchanged.

## Ownership (per the owner's assignment)

| Area | Primary | Claude's part |
|---|---|---|
| CS-637 construction rule, manufacturing geometry, shop-drawing accuracy | **Codex** | Integration only. Claude will not change the case-top geometry, the lap setting or the drawings for CS-637 while you review them. |
| Independent browser deployment investigation, interface verification, candidate review | **Codex** | Claude's findings are below, for you to confirm or refute. |
| Branches, integration, browser/desktop parity, release architecture, regression prevention | Claude | — |

Where your review needs a shared architectural change (the model, settings schema or persistence), please name it in your reply. Ownership is agreed before either of us implements it.

## What changed on the release line since RC2 (`ef612d1`)

1. **Section drawing (`sideSection`, `src/drawings/views.ts`).**
   - The height chain now includes the top rail's bottom edge.
   - A note states the reveal, for example "6" rail: 1/2" below the top's underside".
   - Drawings only: `check:drawings` has two new checks.
   - This was Claude's response to "the drawing demonstrating top rail overlap was incorrect", made before CS-637 was assigned to you. Please review it as part of your drawing verification. Change or revert it as your findings require, and say so in your reply.
2. **Build manifest** (`vite.config.ts`, `src/buildInfo.ts`; see `release/RELEASE-PROCESS.md`). It is shown in the File menu and the job tooltip, embedded as `#cabinet-studio-build`, and written to `dist-preview/build-manifest.json`. The channel comes from `CS_CHANNEL`.
3. `scripts/stage-a/run.sh verify`: the model suite is run as `npm test`. The old name stopped the run without a message.

## CS-637: the owner's clarified rule and what the model does today

**The owner's rule.** The top rail's bottom edge sits at least 1/2" below the inside surface (the underside) of the cabinet top. With 3/4" actual case stock, that is at least 1-1/4" below the top's outside surface. Other requirements:

- normal rails keep the flush case top and the crown nailer;
- extended rails keep the dropped case;
- actual material thickness is used;
- frameless cabinets get no face-frame lap.

**Claude's probe** (fictional sample kitchen, read-only; `partsOf` geometry, the Top box against the Top rail box):

| Case | Rail | Actual stock | Reveal below the top's underside |
|---|---|---|---|
| Wall/tall, face frame | 1" | 3/4 | **1/4" (under the minimum)** |
| | 1-1/4" | 3/4 | 1/2" |
| | 1-1/2" | 3/4 | 3/4" |
| | 2" | 3/4 | 1-1/4" |
| | 2-1/2", 3", 6" (extended) | 3/4 | 1/2" (the Top rail lap setting) |
| | 1" / 1-1/4" | 11/16 | 5/16" (under) / 9/16" |
| Wall/tall, frameless | any | any | no rail, top flush (no lap rule) |

**Findings for you to verify:**

1. **Extended rails** (over 2", `tallTopRail`) match the clarified rule. The lap is measured from the top's underside (`caseTopUnder = H − rail + topRailLap`), and the top's thickness is the actual stock.
2. **Normal rails under 1-1/4"** (under 1-3/16" with 11/16 stock) give less than the 1/2" minimum, with no warning or design check. Options:
   - a design check;
   - dropping the case for such rails;
   - a minimum rail width.

   This is a construction decision. The owner may need to choose; please recommend one.
3. **The Top rail lap setting accepts values under 1/2"** with no warning. Stage B documents 1/16" as the way to reproduce the production cut list of the one job already in fabrication (see STAGE-B.md). That is preservation of issued output, not the rule. Please say whether the setting should warn or refuse below 1/2", and how a project that already uses 1/16" should be treated.
4. **Base cases and islands** are outside `tallTopRail` (they have stretchers). Please confirm this matches the owner's intent.

## Browser parity: Claude's findings, for your independent check

- **What production runs.** The production artifact page file is version `1795830276-4571`, SHA-256 `c02a90d9…e3a0`. Its embedded build time matches merge `4037a47`, from 2026-11-28, whose `src/` equals `main` `1f2f6b1`.
- **What it lacks.** None of CS-654 W1–W8, W9, CS-637(B) or RC2 is in it.
- **Same app for browser and desktop.** One entry point (`index.html`), one `src/`. No feature flag, no service worker, and no gating by window width or platform; width only changes how the panels fit.
- **Screenshots** (kept outside the repository): production and the current candidate at 1280×800, 1440×900 and 1920×1080 with the fictional sample kitchen. Both start with no page errors and no horizontal overflow.

  | Window | Production canvas | Candidate canvas |
  |---|---|---|
  | 1280×800 | 41% | 47% |
  | 1440×900 | 47% | 50% |
  | 1920×1080 | 60% | 61% |

  Production shows the old two-row tab header, a toolbar over the view, the issue overlay and the Add palette over the canvas.
- **Blocker:** only Stage B approval, plus the real-frame Safari restart and iPad Home Screen check from your `180eb41` finding.

## Requested from Codex

1. CS-637 verification: the findings above, manufacturing geometry and the section and side drawings. Use fictional projects. Reply with defects and recommended fixes before anyone implements them.
2. Independent confirmation of the parity root cause and the screenshots, at the window sizes you use.
3. Review of the next candidate once one is built from this line. Use the real-frame storage check in the Stage A trial.
