# Desktop handoff — Phase 7B (QuickBooks bookkeeping automation), first increment

- **Branch:** `sprint/bookkeeping-automation`.
- **Base:** 5f1397c.
- **Not deployed, not merged.** No live QuickBooks writes, no permission changes, no real financial data, no credentials in git.

See `evidence/7B/FEASIBILITY.md` (CS-641).

## Built (synthetic, tested)

- **Posted purchases:** proposal → owner approval (`/fin/review`) → apply once. Covered by stale protection, `requestid` idempotency, verification and an audit log. The guard allows only an update of a Purchase, never a create.
- **The connector:** the propose, list and apply-approved tools appear only for an address given propose access. An AI can't approve.
- **Desktop rules:** classification (financing, transfers, payments, rules, history), bulk approval, proposals and bank-rule rows.

## Tests

| Test | Result |
|---|---|
| `check:bookkeeping` | 27 |
| `check:expense-review` | 40 |
| `check:portal` | clean |
| `tsc` | clean |

## Actions for the owner

1. **Docs access:** allow `developer.intuit.com` and `quickbooks.intuit.com` for the sessions, so the API points can be checked against Intuit's documentation. They're blocked now.
2. **Sandbox:**
   - Create a QuickBooks sandbox company (developer.intuit.com → your app → Sandbox).
   - Approve a separate test deployment of the portal with `QB_ENV=sandbox` and the app's development keys, entered in Cloudflare and never in chat or git.
   - The live sandbox test runs after that.
3. **Bank rules:** export your current rules once (Banking → Rules → Export), kept private, so the generated rule file matches QuickBooks' exact columns.
4. **Later decisions:**
   - make a propose-access connector address for Claude and/or ChatGPT;
   - when ready, set `RECAT_WRITES=on` for the real company;
   - whether rule matches may be approved automatically.

Still open from before: CS-637A; the fireplace clearances (insert installation manual); the visual check of the job-costing controls.
