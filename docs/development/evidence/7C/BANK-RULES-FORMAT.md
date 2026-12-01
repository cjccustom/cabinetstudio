# QuickBooks bank-rules workbook: format and generation (7C)

Read from a real export (kept private, never in this repository) and confirmed by a byte-exact round trip.

## Layout
- BIFF `.xls`; exactly one sheet, named `Worksheet`.
- Row 1: `Rule Name | Rule Conditions | Rule Outputs`. Then one row per rule, **in priority order**.
- Columns 2 and 3 hold compact JSON (no spaces; key order as below):
  - `{"ruleConditions":[{"ruleType":N,"value":V},…],"isAndRule":true}`
  - `{"ruleActions":[{"actionType":N,"value":V},…]}`

## Codes

| Code | Meaning | Status |
|---|---|---|
| condition 1 | Description contains | seen; meaning clear |
| condition 6 | Bank text contains | inferred (used only by transfer rules) |
| condition 10 | Direction: `"-1"` money out, `"1"` money in | seen |
| amount, bank account | ? | **unknown**: no exported rule has one. The generator refuses them. |
| action 0 | Category, or the other account of a transfer | seen |
| action 1 | Memo | seen |
| action 5 | Payee | seen |
| action 7 | Transaction type (`"26"` on transfer rules; `"3"` once) | inferred |
| action 8 | Unknown; `true` on every rule | kept as exported |
| action 10 | Automatically confirm | inferred from one rule; **never generated** |
| action 11 | Unknown; an empty list | kept as exported |

## Behaviour (Intuit help articles)
- Import **replaces** all existing rules. Keep the exported original as the rollback.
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
- QuickBooks accepting a file written by `make_xls.py`. Test by importing into the **sandbox** company first; it has no rules to lose.
- The amount and bank-account condition codes: export a test rule that has both.
- Whether action 10 is "automatically confirm": check that rule in QuickBooks.
