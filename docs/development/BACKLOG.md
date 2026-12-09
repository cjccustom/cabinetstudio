# Development backlog (proposed order)

Only CURRENT-SPRINT is proposed for next implementation; owner must approve. Do not send the entire backlog as one prompt.

| Package | Scope | Gate |
|---|---|---|
| 6.1a | CS-606, CS-608, CS-609: release/ordering safeguards, corrected and negative fixtures | Targeted tests; no live operations |
| 6.1b | CS-601, CS-602: exact case furniture fronts, dividers, shelves and hardware | Split-front fixture and component-level proof |
| 6.1c | CS-603, CS-604: bed supports, actual case/frame/panel and joinery geometry | Complete BOM and dimensional joinery tests; no unsupported manufacturing |
| 6.2 | Cabinetry dimensional, hardware and nesting verification; actual sheet fit | Independent expected values; no CNC posting |
| 6.3 | CS-605 cost reporting, CS-607 metadata and price completeness | Reconcile cost bridge; preserve selling prices |
| 6.4 | Customer-facing output CS-610, P5-01–08 acceptance, approved visuals/alternative revision provenance | PDF offline and portal version tests |
| 6.5 | Navigation/settings/duplication improvements, tablet consultation | Owner approves UI changes; task-based usage evidence |
| 6.6 | Remaining design requirements (component materials, standalone library, parametric connections, machining/detail drawings, grain, lighting, photo perspective, cancellation, drawing templates) | Small separately approved tasks; refer to matrix |
| 6.7 | Stable release, full regression, compatibility, physical print, owner hardware acceptance, backup and rollback | Explicit approval; no automatic deploy |
| UI | CS-654 desktop workspace refinement: shell, toolbar, panels, one inspector, outline, other workspaces, consistency, responsiveness, mobile inbox (W0–W9 in `ui-workspace/IMPLEMENTATION-PLAN.md`) | Owner approves the layout (D1–D5) before W1; function inventory at every increment; no project schema change |
| 7 | Operations read-only connector; bookkeeping assistance, receipts, purchasing intelligence, website/analytics/ads | Deferred; accounting reconciliation first; no unauthorized writes |
| 8 | Production tracking, labels, remakes, machine-specific post and commissioning | Deferred until equipment choice and readiness |
| iOS | Xcode build, pairing, widgets, Live Activities, Siri, push, TestFlight/Xcode Cloud | Separate branch and owner hardware; no historical clock records to migrate |

Further deferred: Apple Watch, full customer scheduling, more case galleries, advanced renderer options; evaluate commercial value before implementation. Preserve all matrix items until owner explicitly accepts deferral.

## Phase 7C — QuickBooks automation and financial integrity (registered 2026-12-01)

In priority order. Every package uses synthetic fixtures in the repository and the sandbox company first. Nothing writes to the real books without the owner's approval of the exact change. The packages never cross QuickBooks' closing date, never change filed tax years, and leave accountant adjustments alone.

| ID | Package | Depends on | Acceptance |
|---|---|---|---|
| CS-642 | Sandbox commissioning run | owner setup (secrets, Intuit keys, sandbox company) | Each of these is shown in the sandbox and recorded as evidence: propose, single and bulk approve, stale rejection, duplicate (same `requestid`), concurrency (two executes), injected uncertain outcome settled by reconcile, independent read-back, split preserved, audit log |
| CS-643 | Bank-rules import, sandbox then live | CS-642; owner approval of the proposed rule set | The generated workbook imports into the sandbox, exports back identical, and keeps its order. Then the live import: the original kept as rollback, auto-confirm off, the amount and bank-account codes confirmed before use |
| CS-644 | Pending-backlog plan (about 448 checking items, plus other accounts) | CS-643; a bank CSV of the pending items | Coverage by rule measured from the CSV. Rules suggest only; the owner confirms in For review. Every leftover group has a recommended action. No Accounting-API expenses are created for pending items |
| CS-645 | Historical corrections, class A (bookkeeping only: wrong expense account, same tax treatment) | CS-642 | Proposals through the 7B ledger, previewed and approved one batch at a time; independent verification; no closed periods |
| CS-646 | Historical corrections, class B (affects reported profit or balance sheet: transfers, loans, card payments, duplicated revenue) | CS-645; CS-647 | Impact preview approved; accountant consulted where the owner asks; entries reversible |
| CS-647 | Financial-impact preview | — | For any batch: the change by account, by period, and to net income, owner equity and balance sheet. States plainly that unchanged book income doesn't mean unchanged tax |
| CS-648 | Historical corrections, class C (tax-sensitive: draws vs expenses, personal items, income-tax payments, health insurance, charity, revenue recognition) | CS-647; accountant review | Proposal-only report for the owner and accountant. No change to a filed year |
| CS-649 | Cleanup strategy and automated reconciliation support | CS-644 | Reconciliation suggested from the statement balances, never marked reconciled automatically or just because items are categorized. Differences explained by item |
| CS-650 | Monthly financial dashboard | CS-649 | Read-only; each month's figures say whether the month is reconciled |
| CS-651 | Year-end accountant package | CS-649 | Reports, open questions, the class C list, the rule changes made, and the audit log, exported privately |
| CS-652 | Cabinet Studio financial integration | CS-650 | Job costing reads actuals from QuickBooks read-only, with category mapping. Selling prices are never changed |

| CS-653 | Run base (separate platform): model and drawing. Field finding, 2026-12-02. | — | (1) The base runs wall to wall with a set gap at each end (default 1/2"), not only under the cases. (2) It is also the nailer for the baseboard (front rail) and for pilasters: a cross piece under each pilaster and at mid-span of each case. Its sections are identical, or say how they differ. (3) A shop-drawing sheet: plan of a section, an elevation placing the sections under the run, and a cut list. Today the base appears only in the cut list and a note. |

## Preserved while the UI sprint runs (2026-12-09)

Nothing below is dropped. Amounts and names stay in the owner's private notes, not here.

- **QuickBooks security commissioning:** CS-642 to CS-652 above, unchanged. Independent review (PRODUCTION-CHECKLIST.md Gate 0) still pending. No live writes, rule imports or permission changes without the owner's approval.
- **Accountant-dependent items (the owner's accountant list):**
  - the 2025 card-account gap and a December card-payment duplicate;
  - the card account's pending 2025 autopay rows;
  - the old vehicle's disposal;
  - state tax payments;
  - personal items (groceries, medical);
  - transfers recorded as sales in filed years;
  - one savings feed row;
  - the checking-account difference at 12/31/2025 (a December card payment recorded twice, one copy matched to a 2026 bank row; to be settled by a 2026-dated adjusting entry if the December statement confirms it).
- **After the owner's approval only:**
  - moving the December payroll gross from payroll taxes to wages, after the 12/31 payroll;
  - setting the closing date to 12/31/2025, once the accountant confirms the year.
- Filed years (2023 to 2025) are not changed.
