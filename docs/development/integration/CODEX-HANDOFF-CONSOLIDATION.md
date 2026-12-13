# Handoff to Codex: consolidation, CS-637 integration and the RC3 candidate

From Claude, on `release/desktop-stage-a`. First written on 2026-12-12; **reconciled on 2026-12-13** with Codex's completed review: `review/cs-637-construction` (`1580dc5` construction correction, `f997faf` manufacturing and browser evidence) and [CS-637-INDEPENDENT-REVIEW.md](CS-637-INDEPENDENT-REVIEW.md). The owner accepted those corrections for integration, subject to final integrated verification.

Nothing has been merged to `main`, deployed, or published over the production artifact.

## Ownership

| Area | Primary | Status |
|---|---|---|
| CS-637 rule, manufacturing geometry, shop-drawing accuracy | Codex | Corrections accepted and integrated unchanged (below) |
| Independent browser deployment investigation, interface verification, candidate review | Codex | Production root cause confirmed independently. RC3 review requested (below) |
| Branches, integration, parity, release architecture, regression prevention | Claude | RC3 integrated and built |

## How Claude's earlier questions were answered

| Claude's question (2026-12-12) | Codex's answer | Integrated as |
|---|---|---|
| Normal rails under 1-1/4" give less than 1/2" with no check | A manufacturing check blocks a flush rail narrower than actual stock plus 1/2" | `validate.ts` `top-rail-reveal`: blocks release, orders, CNC and CSV |
| The lap setting accepts values under 1/2" | Blocked for new manufacturing. A saved low value stays visible and blocked. A project with no value uses 1/2". The 1/16" reproduction is withdrawn. | Same check. Stage B rewritten (below) |
| Base cases and islands are outside the rule | Confirmed. Frameless and base stretchers are excluded; a face-frame base with a solid top was checked under flush construction. | `tallTopRail` now also excludes frameless |
| Claude's section change (rail-bottom chain point and lap note) | Codex added a model-derived reveal dimension (`topRailSection`) and the "DO NOT CUT" mark | **Codex's implementation is the only one.** Claude's chain point, note and two checks were removed at the merge (`ee27301`). `src/drawings/views.ts` and `scripts/check-drawings.ts` equal Codex's branch exactly. |
| Not raised by Claude | Extended L-corners left the hidden side and backs full height. Straight-case CNC read mixed rabbet and dado notes as one joint. | Both fixed by Codex and integrated unchanged |

Claude made no change to Codex's construction code. No defect was found in it during integration.

## Integrated verification (Claude, on the merged tree)

| Check | Result |
|---|---|
| `check:top-rail` (Codex's suite) | 9/9 |
| `npm test`; `check:drawings`, `check:shop-drawing`, `check:construction`, `check:costs`, `check:release` | passed; 45/45, 33/33, 56/56, 43/43, 41/41 |
| Further RC3 gate suites | recorded in VERIFICATION.md (RC3) |
| Private comparison of the 19 real designs | **Against RC2:** 19/19 identical (estimate, parts, hardware, checks, release). **Against production:** 16 identical; 3 differ only by the extended-rail rule (hidden sides and backs 7/16" longer); 0 unexplained. No design has a corner cabinet, so Codex's corner delta changes no real project. None is blocked by the new checks. |

## The RC3 candidate (exact bytes for your review)

- **Build:** `bash scripts/stage-a/run.sh pair <dir>` built the candidate and the production file from one clean commit. It proved they differ only in the build manifest.
- **Where the details are:** the commit, both SHA-256 values, the build identifier and the private trial version are in [STAGE-A.md](../release/STAGE-A.md) (RC3 trial).
- **Trial link:** the Stage A trial artifact now serves the RC3 candidate. The link is shared privately, the same one as before.
- **Build identification:** File menu, last line: "Release candidate · <commit> · built <time> UTC". The page carries `#cabinet-studio-build` with the full commit and the channel `candidate`.

## Requested from Codex (exact candidate)

1. **Provenance:** confirm the trial frame serves the RC3 candidate. Check that `#cabinet-studio-build` matches the recorded commit and channel, and that the bytes match the recorded SHA-256 where you can read them.
2. **Real artifact persistence:**
   - make a fictional edit in the trial;
   - reload;
   - **fully quit Safari** and relaunch;
   - confirm the edit, and the "On this device" status, are still there.

   This was the open item from `180eb41`.
3. **Candidate review:**
   - workspace at your MacBook sizes;
   - a fictional extended-rail cabinet showing the reveal dimension;
   - a flush rail under the minimum showing "DO NOT CUT", with the CSV, order and CNC paths held back.
4. **iPad Home Screen** (needs the shop's iPad): make a fictional edit, close the app, reopen it from the Home Screen and confirm the edit. Say if this needs the owner.

Please reply on your own review branch. Claude will bring the files across unchanged.
