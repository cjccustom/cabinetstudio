# Desktop handoff — 7A closeout (financial import safety)

- **Branch:** `sprint/bookkeeping-review`.
- **Base:** e7dc2ab.
- **Code:** f1bebf5.
- **Head:** the commit that adds this file.
- **Not merged, not deployed.** No portal changes, credentials, writes or real data. No new functionality beyond the safety gate.

## Done

1. **Import integrity:** a file is checked whole before anything is kept, and refused with its reasons, leaving the review exactly as it was, for:
   - a count or total that disagrees with what the connector reported;
   - repeated ids;
   - a non-finite or non-numeric amount;
   - a date that isn't a real day;
   - a backwards or invalid period;
   - any purchase outside the period.

   Other protections:
   - **The cap:** a file at the connector's 3,000 limit is kept with a warning, saved with the import, so it shows again after a restart.
   - **Older files:** a file that would change purchases already here may be older (the connector gives no export time), so they're kept as they were unless the owner chooses the file's version.
2. **Suggestions and decisions:**
   - Suggestions come only from the same payee's earlier, single-account, categorized purchases.
   - A split purchase gets no suggestion and can't be given one account; it says to review its lines in QuickBooks.
   - A purchase that changes loses its decision.
3. **One company per review:**
   - The owner names the company when starting a review and confirms each file is from it; the confirmation covers one file.
   - A file that names its company fixes the review to it, and another company's file is refused.
4. **Privacy:**
   - **Where it's kept:** in this browser only, under its own key. It's never in the shop's shared database, its synced local data or backups, and is never uploaded; the 7A shared-storage hookup was removed.
   - **Saves:** failed saves are shown, and the screen keeps what was saved last.
   - **Two windows:** a save based on an older revision is refused and the newer one loaded, so no update is lost silently.
   - **Controls:** delete from this computer; CSV worklist export.
   - **The CSV:** cells starting = + - @ tab or CR are made text, and CR/LF are quoted.

## Tests actually run

| Test | Result |
|---|---|
| `check:expense-review` | 40 |
| `check:browser-expenses` | 9 (built preview, Chromium, fictional fixture; screenshot in `evidence/7A/`) |
| `check:business` | 97 |
| `tsc` | clean |

## Owner question (gates any further bookkeeping work)

Is the categorization backlog **posted** (purchases in Uncategorized Expense or Ask My Accountant, which this review covers) or **unposted** (bank-feed lines waiting "For review" in QuickBooks, which the connector can't see)?

## Retained limitations

- **Bank feeds:** unposted lines aren't visible.
- **Splits:** per-line amounts and account ids aren't in the connector output.
- **Not covered:** bills, deposits and journals; receipts.
- **Company scope:** owner-confirmed, since the connector's file doesn't name the company.
- **Storage:** browser storage can be cleared by the browser; the review is a worklist, not a record.
- **Untried:** live data.

Preserved: CS-623 to CS-626 and the drawing and furniture items. The stable release is still deferred.

## Owner answer (2026-11-30)

"Uncategorized or pending": both. Posted uncategorized purchases are covered here. Pending bank-feed lines are not reachable by the connector. A read-only bank or card statement import is a possible next increment, awaiting assignment.
