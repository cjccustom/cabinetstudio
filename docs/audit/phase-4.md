# Phase 4: business management, money, decisions, procurement, scheduling, and the owner's business

Branch `phase-4`, from `a5b77d2` (main as published at version 312). Synthetic data only. Nothing was
deployed, published, sent to a client or written to QuickBooks.

## Commits

| Commit | Group | What |
|---|---|---|
| 860ba5b | 1 | Each alternative is priced on its own. The released design never follows the screen. Assemblies can be locked or detached, and resize uses the saved layout. |
| 0f0accb | 1 | Drawing QA is measured in the browser: tables and notes cut off, labels past the border, figures overlapping. |
| a638521 | 1 | Portal: shop-key rotation with a changeover period (`SHOP_KEY_NEXT`). **Not deployed.** |
| 87bfde5 | 2/3/5 | Records: cost ledger, receivables as signed, purchases, capacity plan, decisions, summaries, history, stable job keys, schema 4. |
| 03fe16b | 2/3/5 | Dashboard tab; job business section on the Clients page; money going out and cash flow; planning and history. |
| 96d0918 | 6 | Portal: a separate, read-only financial reports connector. **Not deployed.** |
| 033e8c8 | 6 | Models: financial baseline, expansion scenarios, owner time and CNC, pipeline, manufacturing orders; backup version 3. |
| cb5447f | 6 | Business tab, a Sales section on each client, owner cards on the Dashboard. |

## Tests (all passing)

| Suite | Result |
|---|---|
| `npm test` (model) | passed |
| `check:audit` | 100 |
| `check:failures` (portal failure injection, key rotation) | 22 |
| `check:design` | 72 |
| `check:drawings` | 43 |
| `check:phase4` (alternative pricing, lifecycle, ledger, receivables, procurement, capacity, decisions, backup) | 93 |
| `check:business` (baseline, expansion, owner time and CNC, pipeline, orders, finance connector access and read-only enforcement, backup v3) | 97 (new) |
| `check:browser` (saves, schema 4) | 16 |
| `check:browser-design` (measured drawing QA) | 15 |
| `rehearsal` | passed |
| `bench` | no regression |
| `tsc -p .`, `check:portal` | clean |

There was also a browser check of the Business tab at 1400 px and 390 px wide. It covered every section, a CSV import, the Dashboard and a client's Sales section: no errors and no horizontal scrolling.

## Group 6: the strategic supplement

### 1. QuickBooks financial data and the AI connector

**Review of the existing integration.**
- OAuth scope is `com.intuit.quickbooks.accounting`. It already covers every report and query needed, so no new consent is required.
- Tokens live in the worker's storage. The app never sees them.
- The shop connector can create invoices and record payments. It stays as it is.

**New connector at `/fin/<token>`** (`portal/src/fin.ts`), separate from the shop connector. Its tools:
- profit and loss (by month, quarter or year; accrual or cash);
- balance sheet;
- cash flow statement;
- expense transactions;
- vendor bills;
- aged receivables and aged payables;
- chart of accounts;
- sales by customer;
- a monthly baseline: every P&L account by month, plus distributions from equity accounts named distribution or draw;
- trends by year.

**Read-only in code.**
- Every call goes through `finGet`.
- It allows only GETs of eight listed reports, and single `SELECT`s of Purchase, Bill, Account and Vendor.
- The invoice and payment tools can't be reached from this connector.
- Dates are validated before they go into a query.
- Every tool is annotated `readOnlyHint`.
- Tests confirm that calling `create_invoice` or `record_payment` here sends nothing to QuickBooks.

**Authentication and revocation.**
- The `/fin` page, opened with the SHOP_KEY, makes one address per AI (for example "Claude" and "ChatGPT").
- Each address is shown once. Only its hash is stored.
- Addresses can be revoked one at a time, or all at once.
- Each address is limited to 240 calls an hour.
- A log keeps the last 200 calls: time, address and tool, never figures.

**Compatibility.**
- Both Claude and ChatGPT (developer mode) accept remote MCP servers over Streamable HTTP, with either no authentication or OAuth.
- The existing shop connector already works in Claude with the same secret-address approach.
- The connector answers JSON-RPC POSTs. GET returns 405, which the spec allows for a server without an event stream.
- Some reports say Claude's org-managed connectors always try OAuth registration. If that happens, the fix is to add it as a personal custom connector.
- **Not yet tried against the live platforms.** That has to happen after deploy, on the QuickBooks sandbox first (`QB_ENV=sandbox`).

**Exposure.**
- Nothing is public. Without a live token, the address is a 404.
- No customer figures are in the repository.
- Sales by customer and receivables do include customer names. That's inherent to those reports.

**Decision for the owner: secret address or OAuth.**
- A secret address is simple and revocable, but anyone holding it can read the reports.
- OAuth would add sign-in and consent per AI, but means building an authorization server in the worker. That's about a day's work.

### 2. Historical financial baseline

**Import.**
- QuickBooks "Profit and Loss by Month" CSV export, or the connector's monthly baseline as JSON.
- Each account is classified once. A guess comes from its section and name, and the owner can change it in the table.
- The classes are: revenue, cost of goods, operating expense, owner's W-2 wages, owner's payroll taxes, depreciation, interest, other, or left out.

**What it shows.**
- Monthly and annual revenue, cost of goods sold, gross profit and operating expenses.
- Profit before the owner, and net business profit after W-2 pay.
- Distributions kept apart. They are equity, not expense.
- Cash: the bank change where known, otherwise an estimate that is labelled as one.
- Seasonality.
- Average project, from sold jobs.
- Break-even revenue a month four ways: without the owner, with W-2 pay, with everything the owner took, and in cash.

**Shown on screen when it applies:** a short history, no owner pay found, no cost of goods, and estimated cash.

### 3. Shop expansion planning

**Inputs.**
- Capital items, each either bought or financed, depreciated straight-line.
- Occupancy, utilities, insurance, marketing, maintenance, software and other monthly costs.
- Tooling and consumables per CNC hour.
- An amortized loan.
- Working capital.
- The owner's hours and production share, before and after the CNC.
- Revenue per production hour, before and after.

**Expense and cash kept apart.**
- Depreciation is an expense but not cash.
- Loan principal is cash but not an expense. Only the interest is an expense.

**Outputs.**
- Added cost a month, in the books and in cash.
- Incremental and total break-even, and the projects needed.
- Operating profit and year-one cash flow.
- Payback against carrying on as now, in conservative, expected and optimistic cases.
- Sales are capped at what the owner's hours can build, and the warning says so.

### 4. Owner capacity and CNC productivity

**New clock tasks:**
- Consult & estimate
- CNC setup
- CNC run (attended)
- Finish prep
- Admin
- Rework

**Activities.** Each clock task maps to an activity: consultation, design, purchasing, setup, attended machining, assembly, finish prep, finishing, install, admin, rework. Each activity counts as production, selling, overhead or rework.

**CNC run log.** It is kept apart from the owner's time and records whether each run was attended. Unattended hours worked alongside the owner's are counted.

**Production hours a week** come from the settings until the clock has a month of data. After that, the clock's actual share decides.

**Planning.** Once the owner's hours are set on the Business tab, the Job & clock plan holds shop and install hours together to the owner's production hours.

**Before and after the CNC,** from the date it went into use: revenue per owner hour, hours per $1,000, rework and machine hours.

### 5. Sales pipeline

**Each client's Sales section records:** inquiry, project type, rough value, qualification, consultation, follow-up, quote, outcome and lost reason. Blank fields come from the job: the first meeting, the first proposal published, the signature, or the Not Sold folder. The lead is carried in each job's summary.

**The report shows:**
- inquiry-to-quote and quote-to-sale rates;
- average value and sales cycle;
- revenue and profit by source (profit only once costs are complete);
- lost reasons;
- the inquiries, quotes and sales a month the target needs;
- open quotes weighted by the close rate;
- the backlog in weeks of the owner's production.

**Warnings:** sales short of the target, too few inquiries, a thin backlog, sources not recorded, overdue follow-ups.

**Target:** set by hand, otherwise the baseline's break-even with the owner paid.

**Search Console, Analytics, Squarespace, Business Profile and ads** were looked into, not built. Each needs its own OAuth app and a deploy. Google's read APIs fit the same read-only pattern, so they're a good next step.

### 6. Owner's dashboard

Added to the Dashboard, alongside the existing attention items, proposals, sold work, payments, the next two weeks, decisions and purchasing:
- cash on hand (typed in);
- coming in and going out over 30 days;
- the owner's production hours left over 4 weeks;
- the CNC's load over 4 weeks, from sheets in sold work and orders;
- pipeline warnings.

No employee management was added.

### 7. Manufacturing-only work

**What an order is.** Contract CNC cutting, components, HDF doors, panels, furniture parts and repeat products. There's no room design, portal or install.

**Pricing.** The price is worked out from:
- material with markup;
- CNC time at the machine rate;
- the owner's hands-on time;
- setup.

It also shows the owner's hours (setup, the attended share of the run, hands-on work), dollars per owner hour, and what's left for the machine and overhead.

**Workflow:** quote → ordered → in production → ready → delivered → invoiced → paid, or lost. Orders can be repeated. They count in the pipeline, the CNC load and the owner's hours.

**Invoicing stays in QuickBooks.** Marking an order invoiced only records it.

## Decisions taken

- QuickBooks remains the system of record. The baseline is imported, never edited back.
- Labor-standard suggestions and history are shown, never applied.
- Calendar appointments are never moved by the plan.
- The financial baseline is stored in the artifact's shared database, as one document.
  - Anyone the artifact is shared with can read it. It's private to the owner today.
  - If the artifact is ever shared, the baseline should move to the portal.
- A shop backup (version 3) includes the baseline, scenarios, orders, CNC runs and owner settings.
- A restore keeps a newer baseline over an older one.

## Outstanding, and what needs the owner's approval

1. **Portal deploy, approval needed.** It brings:
   - `SHOP_KEY_NEXT` key rotation (authentication);
   - the `/fin` financial connector (a new live integration that reads accounting data).

   After deploy:
   - try `/fin` with `QB_ENV=sandbox`;
   - make one address each for Claude and ChatGPT, and add them as custom connectors with no authentication;
   - switch to the live company only once the sandbox answers look right.
2. **Group 4 (portal) not started:**
   - drawing-set approvals (revision, fingerprint, alternative, timestamp, identity);
   - client selections with deadlines and the change-order route;
   - timeline, outstanding actions, care and warranty documents;
   - labels on AI-enhanced renderings;
   - mobile and isolation tests.

   It needs its own portal deploy. The app-side decision records (`model/decisions.ts`, the Clients page) are ready for it.
3. **Not checked against real QuickBooks responses yet:**
   - the GeneralLedger column options used for distributions;
   - the open-bills filter.

   The tests run against a stand-in that follows Intuit's documented shapes.
4. **Website, analytics and advertising integrations** are not started (see section 5).
5. **The fromDesign fix from earlier in this phase:** the shop job's materials now include the finisher's cost in estimate or allowance mode. Quote totals are unchanged.
