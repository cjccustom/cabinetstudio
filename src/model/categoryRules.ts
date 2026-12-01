// Categorization rules (7B): the owner's standing decisions, applied to the review queue (7A) so most
// uncategorized posted purchases come with a suggestion, and approved ones go out as proposals to the
// bookkeeping connector (which previews, waits for approval on /fin/review, and applies once).
//
// In order, first match wins, and the first three are never auto-categorized as expenses:
//   financing   loan, line of credit, note or lease payments: principal isn't an expense; split by hand
//   transfer    money moved between the business's own accounts (named, or "transfer" in the text)
//   payment     a credit card or bill payment (paying a card already carrying the expenses): not an expense
//   rule        the owner's merchant / amount / memo rules, most specific first
//   history     the account the same payee's earlier single-account purchases were posted to
// Rules are data the owner keeps; nothing here writes to QuickBooks. Kept private (this computer), like the review.
import type { ExpenseItem, ExpenseReview } from './expenseReview';
import { isSplit, isUncategorized, suggestAccount } from './expenseReview';

export interface CategoryRule {
  id: string;
  /** Payee contains this (case and punctuation ignored); empty = any payee. */
  payee?: string;
  /** Exact payee match instead of "contains". */
  payeeExact?: boolean;
  /** Amount range, inclusive (absolute amounts). */
  min?: number;
  max?: number;
  /** Memo contains this. */
  memo?: string;
  /** Paid from this bank or card account. */
  paidFrom?: string;
  /** What to do: put it in an account, or mark it as not an expense. */
  action: { kind: 'account'; account: string } | { kind: 'transfer' } | { kind: 'payment' } | { kind: 'financing' };
  /** The owner made or approved it; history-derived suggestions are never rules until approved. */
  approved: boolean;
  createdAt: number;
  note?: string;
}

export type ClassKind = 'financing' | 'transfer' | 'payment' | 'rule' | 'history' | 'none';
export interface Classification { kind: ClassKind; account?: string; ruleId?: string; basis: string; /** Safe to propose as an expense recategorization. */ proposable: boolean }

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const FINANCING = /\b(loan|line of credit|loc|note payable|lease|financing|sba|mortgage|principal)\b/;
const TRANSFER = /\b(transfer|xfer|online banking transfer|to savings|from savings|to checking|from checking)\b/;
const CARD_PAYMENT = /\b(payment thank you|autopay|card payment|credit card payment|amex|american express|chase card|capital one|discover|citi card|epay)\b/;

/** The settings a classification needs: the business's own bank and card account names (for transfers and card payments). */
export interface OwnAccounts { bank: string[]; cards: string[] }

function ruleMatches(r: CategoryRule, x: ExpenseItem): boolean {
  if (r.payee) { const p = norm(x.payee), q = norm(r.payee); if (!(r.payeeExact ? p === q : p.includes(q))) return false; }
  const a = Math.abs(x.amount);
  if (r.min != null && a < r.min - 0.005) return false;
  if (r.max != null && a > r.max + 0.005) return false;
  if (r.memo && !norm(x.memo).includes(norm(r.memo))) return false;
  if (r.paidFrom && norm(x.paidFrom) !== norm(r.paidFrom)) return false;
  return true;
}
/** More conditions = more specific; exact payee beats contains; a narrower amount range beats a wider one. */
const specificity = (r: CategoryRule) => (r.payee ? (r.payeeExact ? 4 : 3) : 0) + (r.memo ? 2 : 0) + (r.paidFrom ? 1 : 0) + (r.min != null || r.max != null ? 1 + 1 / (1 + ((r.max ?? 1e9) - (r.min ?? 0))) : 0);

export function classify(x: ExpenseItem, all: ExpenseItem[], rules: CategoryRule[], own: OwnAccounts = { bank: [], cards: [] }): Classification {
  const text = `${norm(x.payee)} ${norm(x.memo)}`;
  const ownNames = [...own.bank, ...own.cards].map(norm).filter(Boolean);
  const approved = rules.filter((r) => r.approved && ruleMatches(r, x)).sort((a, b) => specificity(b) - specificity(a));
  const forced = approved.find((r) => r.action.kind !== 'account');
  if (FINANCING.test(text) || forced?.action.kind === 'financing') return { kind: 'financing', ruleId: forced?.action.kind === 'financing' ? forced.id : undefined, basis: 'Looks like a loan, lease or line-of-credit payment: principal isn’t an expense; split principal and interest by hand', proposable: false };
  if (forced?.action.kind === 'transfer' || TRANSFER.test(text) || ownNames.some((n) => n && norm(x.payee) === n)) return { kind: 'transfer', ruleId: forced?.action.kind === 'transfer' ? forced.id : undefined, basis: 'A transfer between the business’s own accounts: record it as a transfer, not an expense', proposable: false };
  if (forced?.action.kind === 'payment' || CARD_PAYMENT.test(text) || own.cards.map(norm).some((n) => n && text.includes(n))) return { kind: 'payment', ruleId: forced?.action.kind === 'payment' ? forced.id : undefined, basis: 'A card or bill payment: the expenses are on the card or bill already; match it, don’t expense it', proposable: false };
  const acct = approved.find((r) => r.action.kind === 'account');
  if (acct && acct.action.kind === 'account') return { kind: 'rule', account: acct.action.account, ruleId: acct.id, basis: `Rule: ${describeRule(acct)}`, proposable: !isSplit(x) };
  const h = suggestAccount(x, all);
  if (h) return { kind: 'history', account: h.account, basis: h.basis, proposable: !isSplit(x) };
  return { kind: 'none', basis: 'No rule and no earlier history', proposable: false };
}

export function describeRule(r: CategoryRule): string {
  const bits = [r.payee ? `payee ${r.payeeExact ? 'is' : 'contains'} “${r.payee}”` : 'any payee', r.min != null || r.max != null ? `amount ${r.min != null ? `≥ $${r.min}` : ''}${r.min != null && r.max != null ? ' and ' : ''}${r.max != null ? `≤ $${r.max}` : ''}` : '', r.memo ? `memo contains “${r.memo}”` : '', r.paidFrom ? `paid from ${r.paidFrom}` : ''].filter(Boolean);
  const to = r.action.kind === 'account' ? r.action.account : r.action.kind;
  return `${bits.join(', ')} → ${to}`;
}

/** A rule from a decision: "always put this payee in that account" (the owner approves it by making it). */
export const ruleFromDecision = (x: ExpenseItem, account: string, id: string, at = Date.now(), withAmount = false): CategoryRule =>
  ({ id, payee: x.payee ?? '', payeeExact: true, ...(withAmount ? { min: Math.abs(x.amount), max: Math.abs(x.amount) } : {}), action: { kind: 'account', account }, approved: true, createdAt: at });

export interface BulkRow { item: ExpenseItem; cls: Classification }
/** The queue with classifications, for bulk approval: only uncategorized, posted, non-split items. */
export function classifyQueue(rv: ExpenseReview, rules: CategoryRule[], own?: OwnAccounts): BulkRow[] {
  const all = Object.values(rv.items);
  return all.filter(isUncategorized).sort((a, b) => a.date.localeCompare(b.date)).map((item) => ({ item, cls: classify(item, all, rules, own) }));
}

/**
 * Approve many at once: every row whose classification is proposable and whose kind is among `kinds`
 * gets a decision for its account (rows already decided are left as they are). Returns the new review.
 */
export function bulkApprove(rv: ExpenseReview, rows: BulkRow[], kinds: ClassKind[] = ['rule'], at = Date.now()): { review: ExpenseReview; approved: string[] } {
  const decisions = { ...rv.decisions };
  const approved: string[] = [];
  for (const r of rows) {
    if (!r.cls.proposable || !r.cls.account || !kinds.includes(r.cls.kind)) continue;
    if (decisions[r.item.sourceId] && decisions[r.item.sourceId].status !== 'open') continue;
    decisions[r.item.sourceId] = { status: 'chosen', account: r.cls.account, note: r.cls.basis, at };
    approved.push(r.item.sourceId);
  }
  return { review: { ...rv, decisions }, approved };
}

/** The chosen decisions as proposals for the bookkeeping connector's propose_recategorization (one per purchase). */
export function toProposals(rv: ExpenseReview): { purchase_id: string; to_account: string; reason: string }[] {
  return Object.entries(rv.decisions).filter(([id, d]) => d.status === 'chosen' && d.account && rv.items[id] && !isSplit(rv.items[id]) && /^Purchase:\d+$/.test(id))
    .map(([id, d]) => ({ purchase_id: id.split(':')[1], to_account: d.account!, reason: d.note ? `Owner-approved: ${d.note}` : 'Owner-approved in the desktop review' }));
}

/**
 * The owner's account rules as rows for QuickBooks' own bank rules (for bank-feed items still "For review",
 * which the API can't reach). Column layout follows QuickBooks' rule fields as understood here and MUST be
 * checked against a file exported from the company (Banking → Rules → Export) before importing.
 */
export function bankRuleRows(rules: CategoryRule[]): string[][] {
  const head = ['Rule Name', 'Apply To', 'Bank Account', 'Condition Field', 'Condition Operator', 'Condition Value', 'Amount Min', 'Amount Max', 'Transaction Type', 'Category', 'Payee', 'Memo', 'Auto-add'];
  const rows = rules.filter((r) => r.approved && r.action.kind === 'account' && r.payee).map((r) => [
    `CS ${r.payee}`.slice(0, 50), 'Money out', r.paidFrom ?? 'All', 'Description', r.payeeExact ? 'Is exactly' : 'Contains', r.payee!, r.min != null ? String(r.min) : '', r.max != null ? String(r.max) : '', 'Expense', (r.action as { account: string }).account, r.payee!, '', 'No',
  ]);
  return [head, ...rows];
}
