# Desktop handoff — 7A (QuickBooks read-only bookkeeping foundation)

- **Branch:** `sprint/bookkeeping-review`.
- **Base:** e46d798.
- **Code:** f0b8c65.
- **Head:** the commit that adds this file.
- **Not merged, not deployed.** The portal and connector are unchanged: nothing to deploy, no new credentials.

## The data path, as found

| Path | What it is | Used here |
|---|---|---|
| CJC Finance connector (`portal/src/fin.ts`, `/fin/<token>`) | Read-only MCP for ChatGPT or Claude. Only GETs of listed reports, and single SELECTs of Purchase, Bill, Account and Vendor. Includes `expense_transactions`. | Yes: its JSON output is the input. |
| Cabinet Studio desktop | No QuickBooks access of its own. The financial baseline is imported from a QuickBooks CSV or the connector's JSON. | The same pattern. |
| The shop connector's QuickBooks tools (invoices, items) | Invoicing. | No. |
| Bank feeds ("For review"), receipts | Not in the QuickBooks API the connector reads. | **Not available.** |

## Done (CS-636): Business tab → Expense review

1. The owner asks the connector for `expense_transactions` for a period, saves the result as .json, and opens it here.
2. **Reconciled:** the purchases read are checked against the connector's own count and total. A mismatch, or the 3,000 cap, is said plainly.
3. **The queue:** posted purchases in Uncategorized Expense, Ask My Accountant or suspense, or with no account. Each shows its QuickBooks id, date, payee, amount, memo and current account.
4. **Suggestions:** an account taken from the same payee's posted history, with the purchases it came from. With no history or a tie, there is no suggestion.
5. **Possible duplicates:** the same payee and amount within 3 days are flagged and never merged.
6. **Manual review:** the owner picks the account or leaves it; a CSV worklist goes to QuickBooks by hand. Nothing is categorized or posted automatically, and nothing is written to QuickBooks.
7. **Duplicate prevention:** purchases are keyed by QuickBooks id. A re-import adds only new ones and keeps decisions, and one recategorized in QuickBooks drops off the queue.
8. **Wording:** the panel says these are transactions as posted, not an accrual or cash report, not the complete books, and not any job's profit.

## Gaps (stated in the app and the register)

- **Bank feeds:** unposted "For review" lines can't be seen.
- **Split purchases:** shown with all their accounts. The connector gives account names, not per-line amounts or account ids.
- **Not covered:** bills, deposits and journal entries; receipt data.
- **Live books:** not tried. The evidence is synthetic (`evidence/7A/fictional-expense-transactions.json`, produced by the real connector code with QuickBooks stubbed).

## Tests actually run

| Test | Result |
|---|---|
| `check:expense-review` | 20 |
| `check:business` | 97 |
| `tsc` | clean |

**Not run:** a browser pass of the panel, or the broad regression.

## Safe next step

The owner runs it once on a real export, kept off GitHub. If per-line amounts are wanted, extend the connector's read-only output; that is a portal deploy, needing approval.

Preserved: CS-623 to CS-626, the furniture issues and the drawing limitations. The stable desktop release is still deferred.
