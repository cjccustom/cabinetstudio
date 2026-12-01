// 7C: QuickBooks Online's bank-rule export/import worksheet. One sheet ("Worksheet"), three columns:
// Rule Name | Rule Conditions | Rule Outputs, the last two holding compact JSON with numeric codes.
// Intuit doesn't publish the layout; the codes below are read from a real export, and the ones marked
// "inferred" still need confirming in QuickBooks. Unknown codes are kept exactly as found and never
// generated. Importing replaces every existing rule, and QuickBooks applies the first matching rule in
// list order, so this module also finds duplicates, shadowed rules, broad text and auto-add.
import { type QboRule } from './categoryRules';

export interface SheetCondition { ruleType: number; value: unknown }
export interface SheetAction { actionType: number; value: unknown }
export interface SheetRule { name: string; conditions: SheetCondition[]; isAndRule: boolean; actions: SheetAction[] }
export type SheetRow = [name: string, conditions: string, outputs: string];

export const HEADER: SheetRow = ['Rule Name', 'Rule Conditions', 'Rule Outputs'];
export const SHEET_NAME = 'Worksheet';

/** What each code means, as far as it is known. */
export const CONDITION_CODES: Record<number, string> = { 1: 'Description contains', 6: 'Bank text contains (inferred)', 10: 'Direction: "-1" money out, "1" money in' };
export const ACTION_CODES: Record<number, string> = {
  0: 'Category, or the other account of a transfer', 1: 'Memo', 5: 'Payee', 7: 'Transaction type ("26" on transfer rules; inferred)',
  8: 'Unknown; true on every exported rule (kept as found)', 10: 'Automatically confirm (inferred; never generated)', 11: 'Unknown; an empty list (kept as found)',
};

export function parseRow([name, c, o]: SheetRow): SheetRule {
  const cj = JSON.parse(c) as { ruleConditions: SheetCondition[]; isAndRule: boolean };
  const oj = JSON.parse(o) as { ruleActions: SheetAction[] };
  if (!Array.isArray(cj.ruleConditions) || !Array.isArray(oj.ruleActions)) throw new Error(`Rule “${name}”: not the QuickBooks rule layout.`);
  return { name, conditions: cj.ruleConditions, isAndRule: cj.isAndRule, actions: oj.ruleActions };
}
/** Back to the three cells, byte for byte as QuickBooks writes them (key order kept, no spaces). */
export function toRow(r: SheetRule): SheetRow {
  return [r.name, JSON.stringify({ ruleConditions: r.conditions, isAndRule: r.isAndRule }), JSON.stringify({ ruleActions: r.actions })];
}
export function parseSheet(rows: string[][]): SheetRule[] {
  const [head, ...rest] = rows;
  if (!head || head.slice(0, 3).join('|') !== HEADER.join('|')) throw new Error(`The first row isn’t ${HEADER.join(' | ')}.`);
  return rest.filter((r) => r.some((x) => x)).map((r) => parseRow([r[0], r[1], r[2]]));
}

const cond = (r: SheetRule, t: number) => r.conditions.find((c) => c.ruleType === t)?.value;
const act = (r: SheetRule, t: number) => r.actions.find((a) => a.actionType === t)?.value;
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const direction = (r: SheetRule) => ({ '-1': 'out', '1': 'in' } as Record<string, string>)[String(cond(r, 10))] ?? 'any';
export const category = (r: SheetRule) => String(act(r, 0) ?? '');
export const autoAdd = (r: SheetRule) => act(r, 10) === true;
/** The text tests a transaction must pass (field → lowercased text). */
const texts = (r: SheetRule) => r.conditions.filter((c) => c.ruleType !== 10).map((c) => ({ t: c.ruleType, v: norm(c.value) }));

/** Words that say nothing about who was paid: a rule made only of these catches far more than it should. */
const GENERIC = new Set(['deposit', 'deposits', 'online', 'banking', 'withdrawal', 'transfer', 'transfers', 'payment', 'payments', 'ach', 'debit', 'credit', 'check', 'draft', 'entry', 'pos', 'purchase', 'west', 'east', 'north', 'south', 'web', 'automatic', 'thank', 'you', 'fee', 'from', 'to', 'the', 'inc', 'llc', 'co', 'l']);
const broad = (v: string) => v.length < 6 || v.split(' ').every((w) => GENERIC.has(w));
/** Categories whose treatment depends on taxes or the owner, not on bookkeeping alone. */
const TAX = /owner|distribution|draw|compensation|charit|medical|health|^taxes?$|income tax|sales$|revenue|loan/i;

/** Does the payee plausibly name the merchant in the text (word prefixes, a truncated word, or initials)? */
function payeeFits(payee: string, text: string): boolean {
  const p = norm(payee).split(' ').filter((w) => w.length > 1 && !GENERIC.has(w));
  const words = text.split(' ').filter(Boolean);
  const initials = words.map((w) => w[0]).join('');
  return !p.length || p.some((w) => words.some((x) => x.startsWith(w.slice(0, Math.max(4, w.length - 3))) || x.length >= 5 && w.startsWith(x)) || w.length >= 3 && initials.includes(w));
}

export type FindingKind = 'duplicate' | 'redundant' | 'shadowed' | 'broad' | 'payee' | 'autoAdd' | 'tax' | 'unknownCode';
export interface Finding { rule: number; kind: FindingKind; other?: number; note: string }

/** Every finding, by rule number (1 = the first rule under the header). */
export function analyzeSheet(rules: SheetRule[]): Finding[] {
  const out: Finding[] = [];
  const sig = (r: SheetRule) => JSON.stringify([r.conditions, r.isAndRule, r.actions]);
  rules.forEach((r, i) => {
    const n = i + 1;
    for (const c of r.conditions) if (!(c.ruleType in CONDITION_CODES)) out.push({ rule: n, kind: 'unknownCode', note: `Condition code ${c.ruleType} isn’t known; kept as found.` });
    for (const a of r.actions) if (!(a.actionType in ACTION_CODES)) out.push({ rule: n, kind: 'unknownCode', note: `Action code ${a.actionType} isn’t known; kept as found.` });
    if (autoAdd(r)) out.push({ rule: n, kind: 'autoAdd', note: 'Confirms matching transactions without review. Off until the books are clean.' });
    const tx = texts(r);
    if (r.isAndRule && tx.length && tx.every((x) => broad(x.v))) out.push({ rule: n, kind: 'broad', note: `“${tx.map((x) => x.v).join(' + ')}” says nothing about who was paid; it catches unrelated transactions.` });
    const payee = act(r, 5);
    if (payee && !payeeFits(String(payee), tx.map((x) => x.v).join(' '))) out.push({ rule: n, kind: 'payee', note: `Payee “${String(payee)}” doesn’t match the text “${tx.map((x) => x.v).join(' ')}”.` });
    if (TAX.test(category(r))) out.push({ rule: n, kind: 'tax', note: `“${category(r)}”: how this is booked changes taxes or owner equity. Needs the owner (and accountant).` });
    for (let j = 0; j < i; j++) {
      const e = rules[j];
      if (sig(e) === sig(r)) { out.push({ rule: n, kind: 'duplicate', other: j + 1, note: `Same as rule ${j + 1}.` }); break; }
      // e comes first and catches everything r would: same direction (or e any), e's tests each contained in one of r's
      const dirOk = direction(e) === 'any' || direction(e) === direction(r);
      const et = texts(e);
      if (e.isAndRule && r.isAndRule && dirOk && et.length && et.every((x) => tx.some((y) => y.t === x.t && y.v.includes(x.v)))) {
        const same = JSON.stringify(e.actions) === JSON.stringify(r.actions) || category(e) === category(r) && act(e, 5) === act(r, 5);
        out.push({ rule: n, kind: same ? 'redundant' : 'shadowed', other: j + 1, note: same ? `Rule ${j + 1} comes first and already does this.` : `Never applies: rule ${j + 1} comes first, catches everything this would, and does something else (${category(e)}).` });
        break;
      }
    }
    // a later rule that catches everything this one does and does the same: one of the two is enough
    for (let j = i + 1; j < rules.length; j++) {
      const l = rules[j], lt = texts(l);
      if (sig(l) === sig(r) || !(direction(l) === 'any' || direction(l) === direction(r)) || !lt.length) continue;
      if (lt.every((x) => tx.some((y) => y.t === x.t && y.v.includes(x.v))) && JSON.stringify(l.actions) === JSON.stringify(r.actions)) { out.push({ rule: n, kind: 'redundant', other: j + 1, note: `Rule ${j + 1} does the same for wider text; one rule is enough.` }); break; }
    }
  });
  return out;
}

/** A Cabinet Studio rule as a worksheet rule, or why it can't be one yet (only codes seen in a real export are written). */
export function sheetRuleOf(r: QboRule): SheetRule | { rejected: string } {
  if (r.bankAccount !== 'All bank accounts') return { rejected: 'A bank-account condition’s code isn’t known yet (export a test rule that has one).' };
  const conditions: SheetCondition[] = [];
  for (const c of r.conditions) {
    if (c.field === 'Description' && c.op === 'contains') conditions.push({ ruleType: 1, value: c.value });
    else return { rejected: `“${c.field} ${c.op}”: its code isn’t known yet (export a test rule that has one).` };
  }
  conditions.push({ ruleType: 10, value: '-1' });
  const actions: SheetAction[] = r.action.type === 'Expense'
    ? [{ actionType: 0, value: r.action.category }, { actionType: 8, value: true }]
    : [{ actionType: 0, value: r.action.transferAccount }, { actionType: 7, value: '26' }, { actionType: 8, value: true }];
  return { name: r.name, conditions, isAndRule: true, actions };
}

/** Rows for the generator, with the header. Auto-add is removed from every rule, whatever it said. */
export function sheetRows(rules: SheetRule[]): SheetRow[] {
  return [HEADER, ...rules.map((r) => toRow({ ...r, actions: r.actions.filter((a) => a.actionType !== 10) }))];
}
