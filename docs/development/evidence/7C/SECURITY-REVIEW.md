# 7C financial safety review (FINANCIAL-SAFETY.md, owner commit 20c80c2)

Implementation review and evidence for the owner's mandatory release requirements. Sandbox and synthetic
data only. No live permission was changed, no live financial write was made, nothing was deployed to
production and nothing was merged. **Production acceptance still needs an independent review of this
implementation and evidence.**

## 1. Actual scopes and credentials

| Item | Actual | Finding |
|---|---|---|
| Intuit OAuth scope requested | `com.intuit.quickbooks.accounting` only (`portal/src/qb.ts`, `connectUrl`) | No payment (`com.intuit.quickbooks.payment`), payroll or OpenID scopes. Nothing to remove. |
| Where tokens live | Portal KV key `qb`, read only inside the worker (`access()`) | Never returned by any tool, page or audit record. No agent sees a token, a bank login or a bank session. |
| Bank connections | None. Reconciliation uses owner-provided statements and CSV (`src/model/bankFeed.ts`) and accounting reads | Meets the boundary. |
| App keys | `QB_CLIENT_ID`, `QB_CLIENT_SECRET`, `SHOP_KEY`: Cloudflare secrets set by the owner | Not in the repository. |

Note: the same Intuit app and scope serve the separately authorized customer portal (invoices and payment
recording). The accounting scope technically permits more than recategorization. The limit is enforced on
the server (section 3), not by the scope. **Residual risk R1.**

## 2. Tool exposure per client

| Client | Tools | Writes to QuickBooks |
|---|---|---|
| `/fin/<address>`, read | fin_overview, profit_and_loss, balance_sheet, cash_flow, expense_transactions, vendor_bills, accounts_receivable, accounts_payable, chart_of_accounts, sales_by_customer, monthly_baseline, financial_trends | None. Each call passes `finAllowed`: GET of 8 named reports or `select * from` Purchase, Bill, Account or Vendor. Agents never supply a path or SQL; dates are validated. |
| `/fin/<address>`, propose (adds) | propose_recategorization, list_recategorizations | None. A proposal is stored in the ledger. |
| `/fin/<address>`, execute (adds) | execute_approved_recategorizations, reconcile_recategorization, sandbox_inject_fault (sandbox company only) | An owner-approved recategorization only, through the gateway. |
| Owner, `/fin/review` (SHOP_KEY) | approve or reject, bound to the page shown | None directly. |
| Owner, `/fin` (SHOP_KEY) | make or revoke addresses; **emergency stop / allow writes** (new) | None. |
| Shop connector (customer portal; separately authorized; unchanged) | jobs, files, clock, appointments, `qb_status`, `qb_items`, `qb_settings`, `qb_connect_link`, `create_invoice`, `record_payment` | Invoices, customers, payment *records*. |

No tool approves anything. No tool takes a URL, path, SQL or raw payload. No `/fin` address carries the
shop connector's tools. The bookkeeping clients have no invoice, payment, transfer or bank tool.

**For owner review (flagged, not changed):**
- The shop connector's `create_invoice` turns on QuickBooks online card and ACH payment for the
  customer (`AllowOnlineCreditCardPayment` and `AllowOnlineACHPayment`). The customer pays Intuit
  directly; no agent moves money. This is the existing approved portal workflow, so it is preserved.
- The shop connector's `record_payment` *records* a check or cash payment the owner received. It
  initiates nothing.
- The shop connector's `qb_connect_link` returns the owner's QuickBooks reconnect page. It returns no
  token.
- The shop connector is not a bookkeeping agent. It should stay with the owner only, never given to a
  bookkeeping AI. Removing `record_payment` and `qb_connect_link` from it is the owner's call.

## 3. Server-side enforcement (new in this change)

`portal/src/finPolicy.ts` `gateway()` wraps every QuickBooks call the recategorization ledger makes.
`runOp` refuses to run with an ungated call.

- **Default-deny allowlist.** Only four calls are permitted:
  - `GET purchase/<digits>`
  - `GET query` with exactly the fixed accounts query
  - `GET preferences` (the closing date)
  - `POST purchase` as an update (`Id`, `SyncToken`, `requestid`; no `operation`, so no create, delete or void)

  Everything else is refused before any request is made: other paths, schemes, `..`, `?` in the path, extra
  query keys, any other SQL, a body on a read, other methods. Payment, banking, transfer, deposit, journal,
  invoice, user, token and admin entities are also named in `NEVER` and refused outright.
- **Exact change only.** `changeAllowed()` in `recat.ts` runs before every write. It requires:
  - the approved purchase, at the approved SyncToken;
  - every field identical except the approved lines' `AccountRef`: amounts, date, payee, paid-from
    bank or card account, payment type, memo, line count and order;
  - each moved line in its approved account, every other line unchanged;
  - no line moved to the paid-from account.

  Targets must be Expense, Other Expense or Cost of Goods Sold accounts, checked at proposal.
  Read-back verification (`verify`) is unchanged.
- **Protected periods, fail closed.** A transaction is refused at proposal *and* at write if it is dated
  on or before the later of:
  - the QuickBooks closing date (`BookCloseDate`);
  - the owner lock date `RECAT_LOCK_DATE`.

  The write is also refused if the lock date is missing or malformed, or if the closing date can't be read.
  The closing-date control is never overridden.
- **Emergency stop.** On `/fin` (SHOP_KEY), the owner sets a global KV flag and a per-company flag in
  the ledger. The ledger flag takes effect immediately; the KV flag can take up to about 60 seconds to
  spread.
  - With either flag set, execute and reconcile do nothing.
  - Approved proposals wait, and a direct write through the gateway is refused.
  - A flag that can't be read counts as set.
  - Revoking addresses on `/fin` is unchanged.
- **Writes off by default** for the real company: `RECAT_WRITES` must be `on`. The sandbox is always on.
- **No self-approval.** Approval exists only on `/fin/review` behind the SHOP_KEY. It binds the
  company, environment, the exact proposal revisions shown and a single-use page that expires after one
  hour.
- **Idempotency, concurrency, uncertain outcomes** (from 7B, unchanged):
  - atomic claim, stable `requestid`, read-back;
  - `uncertain` is settled only by reconcile, never re-sent blindly.
- **Input validation.**
  - purchase id: digits;
  - account: at most 100 characters, no control characters;
  - line ids: digits, at most 50;
  - reconcile id: a token;
  - reason: control characters stripped, redacted, kept as text and never acted on.
- **Redacted audit.** `redact()` runs on every audit record and every stored error. It removes:
  - bearer tokens and OAuth fields;
  - JWTs and long secrets;
  - email addresses;
  - token-named keys.

  Refused calls are audited as `refused`.

Browser automation: none is used for financial work, and none is planned. Browser tooling can't enforce
scope, so it isn't used (FINANCIAL-SAFETY.md).

## 4. Evidence

**Synthetic (`npm run check:bookkeeping`, 186 checks pass).** The FINANCIAL-SAFETY block shows that each
case below is refused with no write and no change to the fake books. For endpoint cases it also shows no
outbound call at all:

- every `NEVER` entity, by GET and POST;
- arbitrary destinations: another host, `//`, `..`, a query string in the path;
- other SQL, extra query keys, `operation=delete|void`, a create, DELETE and PUT;
- an ungated ledger;
- injected ids, accounts and line ids;
- an injected reason, which stays plain text with secrets stripped and remains only *proposed*;
- execution without approval;
- tampered approvals: a bank-account target, a line not on the purchase, a changed amount, another
  purchase;
- protected periods: closing date, lock date, lock date missing, closing date unreadable, and the period
  closed after approval;
- kill switch: on, unreadable, then off, after which the waiting approval runs once;
- production without `RECAT_WRITES`;
- replay: execute again, reconcile applied, a used review page, an expired review page;
- concurrent executions, which write once;
- cross-company and cross-environment;
- redaction.

The permitted propose, approve and execute path through the gateway applies exactly the approved change.

**Sandbox (isolated worker `cjc-portal-sandbox`, Intuit sandbox company, `RECAT_LOCK_DATE` 2026-09-30):**
see SANDBOX-RUN.md, section E.

## 5. Residual risks

| # | Risk | Mitigation / owner decision |
|---|---|---|
| R1 | The OAuth scope `com.intuit.quickbooks.accounting` allows far more than recategorization. Intuit has no narrower scope. | All bookkeeping calls go through the server gateway; tokens never leave the worker. The customer portal's own calls (`makeInvoice`, `recordPayment`, `customerFor`) don't go through the gateway: they are the separately approved workflow, reachable only from the shop connector and portal pages. |
| R2 | The API doesn't report whether a purchase's bank side is reconciled. | `RECAT_LOCK_DATE` must be at least the last reconciled statement date and the end of the last filed tax year. The owner sets it before any production write. Without it, everything is refused. |
| R3 | The KV emergency stop can take up to about 60 seconds to spread. | The per-company ledger flag, set by the same button, is immediate. The KV flag also covers a company switch. |
| R4 | Uncertain tax effects (for example, moving between COGS and expense across a year) aren't detected. | The lock date protects filed years. The owner or accountant reviews each proposal; nothing is approved automatically. |
| R5 | Anyone holding the SHOP_KEY can approve. | Same trust as the rest of the portal. Rotation is supported (`SHOP_KEY_NEXT`). |
| R6 | The shop connector (owner-only) has `create_invoice`, `record_payment` and `qb_connect_link`. | Flagged in section 2. It is not exposed to bookkeeping clients. |
| R7 | The production worker still runs the 7B code until a separately approved deployment. Production doesn't yet have `RECAT_LOCK_DATE`. | Once deployed, production proposals and writes refuse until the owner sets `RECAT_LOCK_DATE`, and writes stay off until `RECAT_WRITES=on`. |

## 6. Re-review (2026-12-08)

The release safeguards were confirmed against the code at b25b68f and after it:

- **Default-deny gateway.** `runOp` refuses an ungated call. The gateway is built only in `RecatLedger`
  (`gatedFor`).
- **Exact change only.** `changeAllowed` runs before both the execute and reconcile writes.
- **Protected periods fail closed.** This applies at proposal and at write: no lock date, an unreadable
  closing date, or a date on or before the protected date are all refused.
- **Emergency stop fails closed.** A stop flag that can't be read counts as on. It is checked before any
  claim in execute and reconcile, and again at the gateway.
- **No approval tool.** Approval exists only on `/fin/review`, which needs the SHOP_KEY (checked by hash
  comparison against every accepted key). Each review page is single-use, expires after one hour and is
  bound to the revisions shown.
- **Untrusted text is inert.** Agent text is stored as plain text, redacted, and HTML-escaped on the review
  page (`esc`), so it can't change the page.
- **Read tools are fixed.** `finAllowed` permits fixed reports and code-built queries only; agents supply
  dates, not SQL.

New residual risks:

| # | Risk | Mitigation / owner decision |
|---|---|---|
| R8 | Production `deploy-meta.json` has no `RECAT` Durable Object binding, so the deployed ledger is absent. | Fails closed: every recategorization call answers "not set up". Adding the binding and migration is a reviewed step of PRODUCTION-CHECKLIST.md Gate 1. |
| R9 | The backlog coverage tool reads real bank CSVs. | It runs offline and read-only. Inputs and reports stay in private folders and are never committed; the tool holds no data. |
| R10 | The emergency stop doesn't block proposals or reads. | By design: proposals don't change QuickBooks. To cut AI access entirely, use **Revoke all** on `/fin`. |

**Production release still needs** the independent review, SANDBOX-RUN.md section E complete, and
PRODUCTION-CHECKLIST.md Gates 0 to 3, each separately approved by the owner.
