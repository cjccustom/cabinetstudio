# 7B sandbox commissioning procedure (for owner approval; not started)

The goal is to run the recategorization path against Intuit's **sandbox** company, in a portal deployment that is **separate from production**, before anything touches the real books. Nothing here has been done. Each step marked "(owner)" needs you, and none of it starts without your go-ahead.

## Intuit requirements: what was verified, and what still needs Intuit's docs

**Verified from Intuit's help articles (search results, 2026-12-01):**
- Bank rules are exported and imported as an Excel file: Rules → the ▼ beside New rule → Export rules / Import rules.
- Importing rules **replaces the existing rules**.
- QuickBooks applies **one rule per transaction, in list order**.
- The file layout isn't published; a community answer describes three columns (Rule Name, Rule condition, Rule Outputs) holding coded values.

**Still to verify, because `developer.intuit.com` is blocked in this environment:**
- Purchase update: a full update with `SyncToken`; the "Stale Object Error" on an out-of-date one.
- `requestid` idempotency: its length and how long a request id is remembered.
- That the accounting API has no endpoint for For review items or bank rules.
- Production-key and app-assessment terms for writing with an existing app.

## Isolation

| | Production (today) | Sandbox test (proposed) |
|---|---|---|
| Worker | the live portal | a **separate** worker, for example `cjc-portal-sandbox` |
| QuickBooks | real company, production keys | Intuit sandbox company, **development** keys |
| `QB_ENV` | unset | `sandbox` |
| KV, Durable Objects | live | **new, empty** namespaces |
| `RECAT_WRITES` | unset (writes off) | not needed: writes are always on for the sandbox |
| Data | real | synthetic only |

The ledger is keyed by environment and company id, and every step checks both. So even a misrouted request can't act on a company it wasn't made for.

## Steps

1. **(owner)** At developer.intuit.com → your app, open **Sandbox** and create (or pick) a sandbox company. Note that its company id differs from the real one.
2. **(owner)** In the app's **Development** settings, add the sandbox worker's redirect URI: `https://<sandbox-worker>/qb/callback`.
3. **(owner approval, then me)** Create the separate worker from this branch:
   - **Bindings:** a new KV namespace; the `CLOCK` Durable Object; and the new **`RECAT`** Durable Object with class `RecatLedger`. It needs a migration adding `RecatLedger` as a new SQLite class: a new tag after `clock-v1`.
   - **Variables:** `QB_ENV=sandbox`.
4. **(owner)** In Cloudflare, enter the secrets **yourself**, never in chat or git:
   - `QB_CLIENT_ID` and `QB_CLIENT_SECRET` (the development keys);
   - a test `SHOP_KEY`.
5. **(owner)** Open `/qb/connect` on the sandbox worker and connect the sandbox company.
6. **(owner)** In the sandbox company, enter a handful of synthetic expenses, some in Uncategorized Expense and one split across two accounts.
7. **(owner)** On `/fin`, make two addresses: one with **Propose** and one with **Execute**. Add them to Claude as custom connectors, sandbox only.
8. **The test run (me, with you watching):**
   - **Propose:** from the propose address, propose a few recategorizations. Check the previews, and that QuickBooks is unchanged.
   - **Approve:** on `/fin/review`, confirm the company id and "sandbox" are shown and nothing is ticked. Tick some, approve, and confirm a resubmitted page is refused.
   - **Execute:** from the execute address, execute. In the sandbox company, check that only the account changed and the other line stayed where it was. The audit log should show the SyncTokens before and after.
   - **Stale:** propose one, edit that expense in QuickBooks, approve, execute. It should come back stale, with nothing written.
   - **Uncertain:** cutting the network mid-write can't be staged in Cloudflare easily, so it stays covered by the synthetic tests. If one happens naturally, check that reconcile settles it.
9. **Teardown (owner):**
   - revoke the addresses;
   - disconnect QuickBooks on the sandbox worker;
   - delete the sandbox worker, or keep it for later tests.

## Afterwards (separate approvals)

- **Production:** add the `RECAT` binding and migration to the live portal (a production deploy).
- **Real company:** make the propose and execute addresses.
- **Last:** set `RECAT_WRITES=on` for the real company, the only switch that lets an approved change reach the real books.
