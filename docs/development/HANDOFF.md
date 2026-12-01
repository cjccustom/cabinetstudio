# Desktop handoff — CS-623 to CS-626 (job costing integrity)

- **Branch:** `sprint/job-costing`.
- **Base:** 166fb0f. `sprint/consultation-ready` is preserved at that commit.
- **Code:** 56d8123.
- **Head:** the commit that adds this file.
- **Not merged, not deployed.** Synthetic data only. The quote engine, selling prices and issued proposals are unchanged, and no customer project was touched.

## Done

| Issue | What changed |
|---|---|
| CS-623, actual-cost completeness | Gaps are structured, each blocking or a warning. **Blocking:** the clock isn't finished, a clock is running, clock hours are unconfirmed, orders have no final cost, bills are owed, or costs aren't marked complete. Any of these keeps the actual profit unavailable even with costs marked complete. **Warnings:** no material bill, no subcontractor bill or no hours; they stay listed after completion. Owed material and other bills are now committed costs. |
| CS-624, frozen and current baselines | The ledger and costs panel state the baseline: as sold, with its date, or the current design when nothing was frozen. The drift since sale is shown, not applied. |
| CS-625, structured categories | The estimate, including the frozen one, carries the reconciliation categories. The ledger gives estimated, committed and actual by category id, with unassigned spend apart. "Export job costs (JSON)" is in the costs panel. |
| CS-626, unconfigured overhead | Overhead "not set" is distinct from 0. While it's not set, profit after overhead reads "Not available" in the ledger, reconciliation, costs panel, cost report and export, and the pipeline column says gross. Gross profit is shown separately. |

## Tests

| Test | Result |
|---|---|
| `check:job-costing` | 23 |
| `check:costs` | 43 (one check updated to the null rule) |
| `check:phase4` | 93 |
| `test` | passed |
| `check:business` | 97 |
| `check:construction` | 56 |
| `check:pricing-version` | 41 |
| `tsc` | clean |

## Open

- **Category picker:** there's no category picker yet on the expense or order forms (the data field exists).
- **Saved overhead:** shops whose saved costs hold overhead 0 from earlier saves count as set; clear the field to make it "not set".
- **Proposal publish:** the estimate isn't frozen at publish; the portal keeps the issued proposal.
- **Not run:** the browser pass and the broad regression.
