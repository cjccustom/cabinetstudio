# The 2026 transaction backlog (CS-644, priority)

The owner's answer (2026-11-30): the backlog is two things.

| | Where | How it gets resolved |
|---|---|---|
| A. Unposted bank-feed lines ("For review", about 448 in checking, plus the other accounts) | QuickBooks Banking. The API can't read them. | Correct the bank rules (BANK-RULES-CORRECTION.md), then the owner confirms in batches, rule by rule. The rest the owner categorizes by hand, or new rules are added from the uncovered-merchant list. |
| B. Posted 2026 purchases in Uncategorized, Ask My Accountant or suspense | QuickBooks, readable | The recategorization ledger: proposals, owner approval, execution. Needs production gates 0 to 3 (PRODUCTION-CHECKLIST.md). |

**Do A first.** It is most of the backlog, it needs no production deployment, and rules only suggest
(automatic confirm off).

## A: measure before importing

1. **Owner.** From each bank's and card's own website, download every 2026 transaction as CSV, Jan 1 to
   today. Give them to Claude privately. They never go in the repository.
2. **Claude, optional.** Read the posted 2026 purchases with the read connector. Lines already posted
   (same amount within 5 days) are then set aside.
3. **Claude.** Run `tools/qbo-rules/coverage.ts` with the proposed rule file, the CSVs and `--year 2026`.
   The report, kept privately, gives:
   - how many pending lines a rule takes for certain, in QuickBooks' order, and which rule;
   - how many are uncertain, for example a match only ignoring letter case;
   - how many no rule takes, grouped by merchant, most frequent first.
4. **Owner and Claude.** Add or adjust rules for the most frequent uncovered merchants. Re-run until
   coverage stops improving. Rules with tax-sensitive categories (draws, personal, charity, income tax,
   health insurance) are held for the accountant, never automated (CS-648).
5. **Owner.** Correct the live rules (BANK-RULES-CORRECTION.md), then confirm "For review" a rule at a time,
   checking each batch's suggestions before confirming.

**Limits.**
- Bank-account limits aren't in the rule file, so a rule limited to one account may not apply to another
  account's lines. The report says so.
- Matching that depends on unconfirmed QuickBooks behavior is reported as uncertain, never counted as
  covered.

## First run (2026-12-08, checking account; the figures are kept privately)

- **Field.** Rules match the bank's short "Description" column. The long "Extended Description" column fits
  far fewer lines, so the coverage runs use the short column.
- **Uncertain lines.** Most differ from a rule only in letter case. Whether QuickBooks' "contains" ignores
  case is the most valuable thing to confirm next. The owner can see it in "For review": does an
  upper-case bank line show the rule's suggestion?
- **The held rules decide most of the money.** The proposed set leaves them out: deposits as sales,
  drafts, and online-banking withdrawals as draws. They need the owner's decisions, and the accountant's
  where tax-sensitive.
- **Uncovered groups** are mostly suppliers with no rule, card and loan payments (class B), payroll and
  insurance.
- **Credit card exports** are next.
