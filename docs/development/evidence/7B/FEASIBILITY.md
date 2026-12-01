# Phase 7B: QuickBooks bookkeeping automation, feasibility report

- **Date:** 2026-12-01.
- **Branch:** `sprint/bookkeeping-automation`, from 5f1397c.
- **Data:** synthetic only. No live QuickBooks call was made, and nothing was deployed.

## 1. What exists

| Piece | Today |
|---|---|
| **OAuth** (`portal/src/qb.ts`) | One connection, scope `com.intuit.quickbooks.accounting`. That scope is read **and** write: the portal already creates invoices and records payments with it. **No new Intuit permission is needed to recategorize.** |
| **CJC Finance connector** (`portal/src/fin.ts`) | MCP for Claude and ChatGPT. Read-only by construction: GET of listed reports and single SELECTs only, with an address per AI, revocable, rate-limited and logged. **Kept read-only:** the new tools are separate, below. |
| **Desktop review** (7A) | Private local review of uncategorized posted purchases, opened from the connector's JSON. Built with an import gate, duplicate checks and one company per review. |

## 2. Intuit API capabilities

The official Intuit pages could not be read from this environment, because the network policy blocks `developer.intuit.com` and `quickbooks.intuit.com`. **Everything in this section is from working knowledge of the API and is unverified.** It must be checked against the docs, and against the sandbox, before any live use.

- **Purchase:** it can be updated, including the account on account-based lines. An update sends the full object with its `Id` and current `SyncToken`; an out-of-date `SyncToken` is refused with a "Stale Object Error". The code doesn't rely on this alone: it also compares the `SyncToken` itself before writing.
- **The `requestid` query parameter:** makes a write idempotent, so a retry with the same id returns the first result. The code also keeps its own "applied once" record.
- **Bills, deposits, transfers, journal entries, bill payments:** writable through the API. They're **not used**: the write guard allows only Purchase updates.
- **Bank-feed "For review" items and bank rules:** **not exposed by the API.** Unposted downloaded transactions can't be read, categorized or accepted through it, and rules can't be read or written.

## 3. Pending bank-feed items: native bank rules are the route

- QuickBooks' own **bank rules** apply to downloaded transactions, including those waiting in For review.
- QuickBooks can **export and import rules as a spreadsheet** (Banking → Rules → Export / Import). The exact column layout couldn't be confirmed here.
- **Built:** `bankRuleRows()` turns the owner's approved merchant and amount rules into rule rows, with Auto-add set to No so each item still gets a one-click confirmation in QuickBooks.
- **Before any import:** export the company's current rules once and match the generated columns to that file. Import a small set first.
- **Never:** create an expense to stand in for a pending item. The write guard refuses any create, and the tests cover it.

## 4. Posted transactions: the controlled write path (built, `portal/src/recat.ts`)

1. **Propose.** Only an address made with "propose" access can, from Claude or ChatGPT or from the desktop review. The step is read-only:
   - it reads the purchase and checks the target account (active; expense, other expense or cost of goods sold; not another uncategorized account);
   - it moves only the uncategorized lines by default, or the named lines;
   - it stores a before/after preview with the `SyncToken` and a fingerprint of every other field;
   - it allows one open proposal per purchase.
2. **Approve.** Only the owner, on `/fin/review` with the SHOP_KEY: one, some or all, with before and after shown. An AI has no approve tool.
3. **Apply.** Only approved proposals, each once, and only when writes are on (always for the sandbox; for the real company only with `RECAT_WRITES=on`):
   - the purchase is read again and must be unchanged: the same `SyncToken`, the same fingerprint, and the lines still in the previewed accounts;
   - one update is sent with that `SyncToken` and `requestid=recat-<id>`;
   - the result is checked: moved lines in the new account and everything else as before, or it's marked failed.
4. **Audit log.** Proposed, approved or rejected, applied, stale or failed: who, when, before and after, `SyncToken` before and after, and the request id.

## 5. Local review and rules foundation (built, `src/model/categoryRules.ts`)

- **Classification, first match wins:**
  1. financing: loans, leases, lines of credit; split by hand, never auto;
  2. transfers between own accounts;
  3. card and bill payments, matched rather than expensed;
  4. the owner's merchant, amount, memo and paid-from rules, most specific first;
  5. history (the payee's earlier single-account purchases).
- **Bulk approval:** rule matches by default, and history when asked. Split purchases, transfers, payments and financing are never included, and existing decisions are kept.
- **Rules from decisions:** "always this payee → this account".
- **Proposals for the connector**, and **bank-rule rows** for QuickBooks.
- **Not done yet:** the desktop screen for rules and bulk approval (the model and tests are in place), and a portal-side automatic approval of rule matches. The latter is deliberately left for the owner's decision.

## 6. Browser-assisted categorization (investigated, not built)

For items the API can't reach (For review), a supervised browser session could categorize and confirm items on QuickBooks' Banking page. Examples: Claude in Chrome, or computer use on the owner's computer, signed in as the owner.

- **Workable for small supervised batches,** with the owner watching and confirming each Add.
- **Fragile:** it depends on QuickBooks' page layout. Sign-in and MFA are the owner's.
- **No audit trail of its own:** only QuickBooks' audit log.
- **Intuit's terms on automated use of the web app:** should be checked first.
- **Recommendation:** bank rules first; the browser only as a supervised fallback, never unattended.

## 7. Tests (synthetic)

`npm run check:bookkeeping`: 27 passed. The stand-in QuickBooks behaves like the real one where it matters: the `SyncToken` goes up on each change, a stale one is refused, and a repeated `requestid` gives the first result. The checks cover:

- **Propose:** a preview, with nothing written.
- **Targets:** a bank account, an unknown account and an uncategorized account are each refused; no duplicate proposals.
- **Apply:** not applied unless approved. Approved, it applies once with the right `SyncToken` and request id. Only the account changes. Applying again sends nothing. The audit trail is complete.
- **Stale records:** refused whether the `SyncToken` changed or another field did.
- **Splits:** only the uncategorized line moves.
- **Failed result:** flagged as failed.
- **The write guard:** no create, no other entity, no delete.
- **Connector gating:** read-only addresses get no new tools, and no approve tool exists.
- **Writes off** for the real company unless switched on.
- **Classification:** rule specificity; transfers, payments and financing; history and unapproved rules.
- **Bulk approval, proposals and bank-rule rows.**

Also `check:expense-review` 40, `check:portal`, `tsc`.
