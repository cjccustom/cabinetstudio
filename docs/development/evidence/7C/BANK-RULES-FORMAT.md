# QuickBooks bank-rules workbook: format and generation (7C)

Read from a real export (kept private, never in this repository) and confirmed by a byte-exact round trip.

## Layout
- BIFF `.xls`; exactly one sheet, named `Worksheet`.
- Row 1: `Rule Name | Rule Conditions | Rule Outputs`. Then one row per rule, **in priority order**.
- Columns 2 and 3 hold compact JSON (no spaces; key order as below):
  - `{"ruleConditions":[{"ruleType":N,"value":V},…],"isAndRule":true}`
  - `{"ruleActions":[{"actionType":N,"value":V},…]}`

## Codes

Confirmed means: test rules were made in the sandbox company with known settings, exported (2026-12-02), and read.

| Code | Meaning | Status |
|---|---|---|
| condition 10 | Direction: `"-1"` money out, `"1"` money in | confirmed |
| condition 6 | Description contains | confirmed |
| condition 8 | Description doesn't contain | confirmed |
| condition 13 | Description is exactly | confirmed |
| condition 2 / 3 / 4 | Amount equals / is greater than / is less than. The value is signed as exported: money out is negative (greater than 11.11 on money out → `"-11.11"`) | confirmed |
| condition 1 | Description contains, older form. A live rule with code 1 displays as "Description contains" (owner, 2026-12-02). New rules export as 6. | observed. Analyzed only against other code-1 rules; never generated |
| `isAndRule` | `true` = All, `false` = Any | confirmed |
| bank-account limit | **Not in the file.** A Checking-only rule exports the same as an all-accounts one | confirmed absent; the generator refuses account-limited rules |
| action 0 | Category; on a transfer, the other account | confirmed |
| action 7 | `"26"` = Transfer | confirmed |
| action 8 | Automatically confirm: `true` when on, **absent** when off | confirmed. Generated files never contain it |
| action 1, 5, 10, 11 | seen on real exports (bank text, payee name, `true`, `[]`) | **unconfirmed**; kept as found, never generated |

The first assumption, that code 1 was "Description contains" and code 10 was auto-confirm, was **wrong**. The sandbox export corrected both.

## Behaviour (Intuit help articles)
- Intuit's help says import replaces existing rules. **Observed in the sandbox: it appends**, putting the imported rules after the existing ones, which are left unchanged. Keep the exported original as the rollback either way.
- One rule per transaction: the first match in list order wins.

## Tools
- `src/model/qboRuleSheet.ts`:
  - parse and re-serialize the cells byte for byte;
  - analyze for duplicates, redundant rules (an earlier or later rule already does the same), shadowed rules (an earlier rule catches everything and does something else), broad text, payee mismatch, auto-add, tax-sensitive categories, unknown codes;
  - convert Cabinet Studio rules, refusing any condition whose code is unknown.
- `tools/qbo-rules/make_xls.py`: `write`, `dump` and `same`. It writes the workbook and reads it back to verify.
- Round trip of the real export: `dump`, then `write`, then `same` give identical cells (56 rows), and all 55 rules re-serialize byte-exact.
- Tests: `check:bookkeeping`, worksheet section, fictional rules.

## Not yet verified
- ~~Import acceptance, order and round trip~~: **verified 2026-12-02.** Six generated rules imported and exported back byte-identical, in order (SANDBOX-RUN, section D).
- On import, categories are matched to accounts by name; any name the company lacks has to be picked by hand.
- Condition 1 and actions 1, 5, 10, 11: a test rule using Bank text, a payee and a memo.
