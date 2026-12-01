// Pending bank-feed review (7B): the transactions still waiting "For review" in QuickBooks, from the bank's
// or card's own statement download (CSV), checked against the owner's rules before the rules go into
// QuickBooks. Nothing is posted from here and no expense is ever created for a pending item: the rules go
// into QuickBooks (bank rules), and QuickBooks categorizes the feed itself, with the owner confirming.
import { classify, type CategoryRule, type Classification, type OwnAccounts } from './categoryRules';
import type { ExpenseItem } from './expenseReview';
import { csvRow } from './finance';
import { isDay } from './expenseReview';

export interface BankLine {
  /** Account + date + description + amount + which occurrence of that same line: a re-import adds nothing. */
  id: string;
  account: string;
  date: string;
  description: string;
  /** Negative: money out. */
  amount: number;
}
export interface BankImport { account: string; file: string; at: number; read: number; added: number; already: number; problems: string[] }
export interface PendingReview { lines: Record<string, BankLine>; imports: BankImport[] }
export const emptyPending = (): PendingReview => ({ lines: {}, imports: [] });

const num = (s: string) => { const t = s.replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1'); return t === '' ? NaN : Number(t); };
/** MM/DD/YYYY, M/D/YY or YYYY-MM-DD → YYYY-MM-DD; '' when it isn't a real day. */
export function bankDate(s: string): string {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const out = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : (m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t)) ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : '';
  return isDay(out) ? out : '';
}

/**
 * A bank or card statement CSV: a header row naming a date column, a description column, and either an
 * amount column (negative = money out) or debit and credit (withdrawal and deposit) columns. Each row is
 * checked; bad rows are listed and left out, never guessed.
 */
export function parseBankCsv(text: string, account: string): { lines: Omit<BankLine, 'id'>[]; problems: string[] } {
  if (!account.trim()) throw new Error('Say which bank or card account this file is from.');
  const rows = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim()).map(csvRow);
  const hi = rows.findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /desc|payee|name|memo|details/i.test(c)));
  if (hi < 0) throw new Error('No header row with a date and a description column.');
  const h = rows[hi].map((c) => c.trim().toLowerCase());
  const col = (re: RegExp) => h.findIndex((c) => re.test(c));
  const d = col(/^(posted |posting |transaction |trans\.? )?date$|^date/), de = col(/desc|payee|^name$|details|memo/);
  const am = col(/^amount$|^amount \(|^transaction amount$/), db = col(/debit|withdraw|money out|charges?$/), cr = col(/credit|deposit|money in|payments?$/);
  if (d < 0 || de < 0 || (am < 0 && (db < 0 || cr < 0))) throw new Error('Need a date, a description, and an amount column (or debit and credit columns).');
  const lines: Omit<BankLine, 'id'>[] = [], problems: string[] = [];
  rows.slice(hi + 1).forEach((r, i) => {
    const n = hi + i + 2;
    const date = bankDate(r[d] ?? ''), description = (r[de] ?? '').trim().replace(/\s+/g, ' ');
    let amount = am >= 0 ? num(r[am] ?? '') : NaN;
    if (am < 0) { const out = num(r[db] ?? ''), inn = num(r[cr] ?? ''); amount = Number.isFinite(out) && out !== 0 ? -Math.abs(out) : Number.isFinite(inn) ? Math.abs(inn) : NaN; }
    if (!date) problems.push(`Row ${n}: the date “${r[d] ?? ''}” isn’t a real day.`);
    else if (!description) problems.push(`Row ${n}: no description.`);
    else if (!Number.isFinite(amount)) problems.push(`Row ${n}: no amount.`);
    else lines.push({ account: account.trim(), date, description, amount: Math.round(amount * 100) / 100 });
  });
  return { lines, problems };
}

/** Add a parsed file: each line keyed by account, date, description, amount and occurrence, so repeats and overlapping downloads add nothing. */
export function addLines(pr: PendingReview, parsed: ReturnType<typeof parseBankCsv>, file: string, at = Date.now()): { review: PendingReview; imp: BankImport } {
  const lines = { ...pr.lines };
  const seen = new Map<string, number>();
  let added = 0, already = 0;
  for (const l of parsed.lines) {
    const base = `${l.account}|${l.date}|${l.description}|${l.amount.toFixed(2)}`;
    const k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    const id = `${base}|${k}`;
    if (lines[id]) already++;
    else { lines[id] = { id, ...l }; added++; }
  }
  const imp: BankImport = { account: parsed.lines[0]?.account ?? '', file, at, read: parsed.lines.length, added, already, problems: parsed.problems };
  return { review: { lines, imports: [...pr.imports, imp] }, imp };
}

/** Merchant text for a rule from a bank description: card numbers, store numbers, dates and reference codes taken out. */
export function merchantKey(description: string): string {
  return description.toUpperCase()
    .replace(/\b(POS|DEBIT|PURCHASE|CHECKCARD|CHECK CARD|ACH|WITHDRAWAL|PMT|RECURRING|CARD \d+|VISA|MC)\b/g, ' ')
    .replace(/[#*]\s*\w*\d\w*/g, ' ').replace(/\b\d[\d\-/.]*\b/g, ' ').replace(/\b[A-Z]{2}\s*$/, ' ')
    .replace(/\s+/g, ' ').trim();
}

export interface PendingRow { line: BankLine; cls: Classification; moneyIn: boolean }
/** Every pending line with what the rules would do with it; money in is shown but not categorized as an expense. */
export function classifyPending(pr: PendingReview, rules: CategoryRule[], own?: OwnAccounts): PendingRow[] {
  return Object.values(pr.lines).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((line) => {
    const asItem: ExpenseItem = { sourceId: line.id, date: line.date, payee: line.description, amount: Math.abs(line.amount), accounts: [], paidFrom: line.account, type: null, memo: null };
    return { line, moneyIn: line.amount > 0, cls: line.amount > 0 ? { kind: 'none', basis: 'Money in: not an expense', proposable: false } : classify(asItem, [], rules, own) };
  });
}

/** How far the rules reach: lines each rule catches, and what's left. */
export function coverage(rows: PendingRow[]): { byRule: Record<string, number>; covered: number; outflows: number; uncovered: PendingRow[] } {
  const byRule: Record<string, number> = {};
  const out = rows.filter((r) => !r.moneyIn);
  for (const r of out) if (r.cls.ruleId) byRule[r.cls.ruleId] = (byRule[r.cls.ruleId] ?? 0) + 1;
  const uncovered = out.filter((r) => r.cls.kind === 'none' || r.cls.kind === 'history');
  return { byRule, covered: out.length - uncovered.length, outflows: out.length, uncovered };
}
