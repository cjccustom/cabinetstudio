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

/** Every structural problem with one worksheet row (n = its row number in the sheet). Empty when it has the exported shape. */
export function rowErrors(row: string[], n: number): string[] {
  const e: string[] = [], at = `Row ${n}`;
  if (row.length < 3) return [`${at}: three cells expected.`];
  if (row.slice(3).some((x) => String(x ?? '').trim())) e.push(`${at}: text beyond the third column.`);
  if (typeof row[0] !== 'string' || !row[0].trim()) e.push(`${at}: no rule name.`);
  const obj = (v: string, what: string, keys: string[]): Record<string, unknown> | null => {
    let j: unknown;
    try { j = JSON.parse(v); } catch { e.push(`${at}: ${what} isn’t JSON.`); return null; }
    if (!j || typeof j !== 'object' || Array.isArray(j)) { e.push(`${at}: ${what} isn’t a JSON object.`); return null; }
    const k = Object.keys(j);
    if (k.join('|') !== keys.join('|')) e.push(`${at}: ${what} has keys ${k.join(', ') || 'none'}; the export has ${keys.join(', ')}.`);
    return j as Record<string, unknown>;
  };
  const items = (v: unknown, what: string, code: string) => {
    if (!Array.isArray(v)) { e.push(`${at}: ${what} isn’t a list.`); return; }
    if (!v.length) e.push(`${at}: ${what} is empty.`);
    v.forEach((x, i) => {
      if (!x || typeof x !== 'object' || Array.isArray(x)) { e.push(`${at}: ${what} item ${i + 1} isn’t an object.`); return; }
      const o = x as Record<string, unknown>;
      if (Object.keys(o).join('|') !== `${code}|value`) e.push(`${at}: ${what} item ${i + 1} has keys ${Object.keys(o).join(', ')}; the export has ${code}, value.`);
      if (!Number.isInteger(o[code])) e.push(`${at}: ${what} item ${i + 1}: ${code} isn’t a whole number.`);
    });
  };
  const c = obj(row[1], 'Rule Conditions', ['ruleConditions', 'isAndRule']);
  if (c) { items(c.ruleConditions, 'ruleConditions', 'ruleType'); if (typeof c.isAndRule !== 'boolean') e.push(`${at}: isAndRule isn’t true or false.`); }
  const o = obj(row[2], 'Rule Outputs', ['ruleActions']);
  if (o) items(o.ruleActions, 'ruleActions', 'actionType');
  return e;
}

export function parseRow(row: SheetRow, n = 0): SheetRule {
  const errs = rowErrors(row, n);
  if (errs.length) throw new Error(errs.join(' '));
  const cj = JSON.parse(row[1]) as { ruleConditions: SheetCondition[]; isAndRule: boolean };
  const oj = JSON.parse(row[2]) as { ruleActions: SheetAction[] };
  return { name: row[0], conditions: cj.ruleConditions, isAndRule: cj.isAndRule, actions: oj.ruleActions };
}
/** Back to the three cells, byte for byte as QuickBooks writes them (key order kept, no spaces). */
export function toRow(r: SheetRule): SheetRow {
  return [r.name, JSON.stringify({ ruleConditions: r.conditions, isAndRule: r.isAndRule }), JSON.stringify({ ruleActions: r.actions })];
}
/** The whole sheet: refused, with every problem listed, unless the header and every row have the exported shape. Blank rows are skipped. */
export function parseSheet(rows: string[][]): SheetRule[] {
  const [head, ...rest] = rows;
  const errs: string[] = [];
  if (!head || head.length < 3 || head.slice(0, 3).join('|') !== HEADER.join('|') || head.slice(3).some((x) => String(x ?? '').trim())) errs.push(`Row 1 isn’t exactly ${HEADER.join(' | ')}.`);
  const body = rest.map((r, i) => ({ r, n: i + 2 })).filter((x) => x.r.some((v) => String(v ?? '').trim()));
  for (const x of body) errs.push(...rowErrors(x.r, x.n));
  if (errs.length) throw new Error(errs.join('\n'));
  return body.map((x) => parseRow([x.r[0], x.r[1], x.r[2]], x.n));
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

export type FindingKind = 'duplicate' | 'redundant' | 'shadowed' | 'overlap' | 'broad' | 'payee' | 'autoAdd' | 'tax' | 'unknownCode' | 'notAnalyzed' | 'name';
export interface Finding { rule: number; kind: FindingKind; other?: number; note: string }

/** Why a rule's reach can't be worked out from what is known, or null. Such a rule is never called redundant or
 *  shadowed, and nothing it might catch is assumed either way. */
function notAnalyzable(r: SheetRule): string | null {
  if (!r.isAndRule) return 'its conditions are joined by “any” (isAndRule false), which no exported rule shows';
  const u = r.conditions.find((c) => ![1, 6, 10].includes(c.ruleType));
  if (u) return `condition code ${u.ruleType} isn’t known`;
  const d = r.conditions.filter((c) => c.ruleType === 10);
  if (d.length > 1 || d.some((c) => c.value !== '-1' && c.value !== '1')) return 'its direction condition isn’t one of the exported forms';
  if (r.conditions.some((c) => c.ruleType !== 10 && (typeof c.value !== 'string' || !c.value))) return 'a text condition has no text';
  return null;
}
const dir = (r: SheetRule) => { const d = cond(r, 10); return d === '-1' ? 'out' : d === '1' ? 'in' : 'any'; };
const raw = (r: SheetRule) => r.conditions.filter((c) => c.ruleType !== 10).map((c) => ({ t: c.ruleType, v: String(c.value) }));
/** Whether rule a catches every transaction rule b does ("all"), can't catch any of them ("none"), or neither is
 *  certain ("maybe"). Only exact, case-sensitive containment counts as certain: whether QuickBooks ignores case or
 *  punctuation in “contains” hasn't been confirmed. */
function covers(a: SheetRule, b: SheetRule): 'all' | 'none' | 'maybe' {
  if (notAnalyzable(a) || notAnalyzable(b)) return 'maybe';
  const da = dir(a), db = dir(b);
  if (da !== 'any' && db !== 'any' && da !== db) return 'none';
  if (da !== 'any' && da !== db) return 'maybe';
  const at = raw(a), bt = raw(b);
  return at.length && at.every((x) => bt.some((y) => y.t === x.t && y.v.includes(x.v))) ? 'all' : 'maybe';
}

/** Every finding, by rule number (1 = the first rule under the header). */
export function analyzeSheet(rules: SheetRule[]): Finding[] {
  const out: Finding[] = [];
  const sig = (r: SheetRule) => JSON.stringify([r.conditions, r.isAndRule, r.actions]);
  const sameDoing = (a: SheetRule, b: SheetRule) => JSON.stringify(a.actions) === JSON.stringify(b.actions);
  const names = new Map<string, number>();
  rules.forEach((r, i) => {
    const n = i + 1;
    const prev = names.get(r.name.trim().toLowerCase());
    if (prev) out.push({ rule: n, kind: 'name', other: prev, note: `Same name as rule ${prev}. Whether QuickBooks accepts two rules with one name isn’t confirmed; rename one.` });
    else names.set(r.name.trim().toLowerCase(), n);
    for (const c of r.conditions) if (!(c.ruleType in CONDITION_CODES)) out.push({ rule: n, kind: 'unknownCode', note: `Condition code ${c.ruleType} isn’t known; kept as found.` });
    for (const a of r.actions) if (!(a.actionType in ACTION_CODES)) out.push({ rule: n, kind: 'unknownCode', note: `Action code ${a.actionType} isn’t known; kept as found.` });
    const why = notAnalyzable(r);
    if (why) out.push({ rule: n, kind: 'notAnalyzed', note: `What this rule catches can’t be worked out: ${why}. It is left exactly as it is, and rules around it aren’t called redundant through it.` });
    if (autoAdd(r)) out.push({ rule: n, kind: 'autoAdd', note: 'Action code 10 is true here (read as automatic confirm, not yet confirmed). Generated files leave it out.' });
    const tx = texts(r);
    if (!why && tx.length && tx.every((x) => broad(x.v))) out.push({ rule: n, kind: 'broad', note: `“${tx.map((x) => x.v).join(' + ')}” says nothing about who was paid; it catches unrelated transactions.` });
    const payee = act(r, 5);
    if (payee && !payeeFits(String(payee), tx.map((x) => x.v).join(' '))) out.push({ rule: n, kind: 'payee', note: `Payee “${String(payee)}” doesn’t match the text “${tx.map((x) => x.v).join(' ')}”.` });
    if (TAX.test(category(r))) out.push({ rule: n, kind: 'tax', note: `“${category(r)}”: how this is booked changes taxes or owner equity. Needs the owner (and accountant).` });
    // an earlier rule that catches everything this one would: this one never applies (whatever lies between)
    for (let j = 0; j < i; j++) {
      const e = rules[j];
      if (sig(e) === sig(r)) { out.push({ rule: n, kind: 'duplicate', other: j + 1, note: `Same as rule ${j + 1}; it never applies.` }); break; }
      if (covers(e, r) === 'all') {
        const same = sameDoing(e, r);
        out.push({ rule: n, kind: same ? 'redundant' : 'shadowed', other: j + 1, note: same ? `Never applies: rule ${j + 1} comes first, catches everything this would, and does the same.` : `Never applies: rule ${j + 1} comes first, catches everything this would, and does something else (${category(e)}).` });
        break;
      }
    }
    if (out.some((f) => f.rule === n && ['duplicate', 'redundant', 'shadowed'].includes(f.kind))) return;
    // a later rule doing the same for wider text: this one can go only if nothing in between could take its transactions
    for (let j = i + 1; j < rules.length; j++) {
      const l = rules[j];
      if (sig(l) === sig(r) || !sameDoing(l, r) || covers(l, r) !== 'all') continue;
      const between = rules.slice(i + 1, j).map((k, x) => ({ k, at: i + 2 + x })).filter(({ k }) => !sameDoing(k, r) && covers(k, r) !== 'none');
      out.push(between.length
        ? { rule: n, kind: 'overlap', other: j + 1, note: `Rule ${j + 1} does the same for wider text, but ${between.length > 6 ? `${between.length} rules` : `rule${between.length > 1 ? 's' : ''} ${between.map((x) => x.at).join(', ')}`} between them may take some of these transactions if this one is removed. Keep it, move it next to rule ${j + 1}, or check against real bank descriptions first.` }
        : { rule: n, kind: 'redundant', other: j + 1, note: `Rule ${j + 1} does the same for wider text, and no rule between them can take these transactions; one rule is enough.` });
      break;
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
  if (r.action.type !== 'Expense') return { rejected: 'Transfer rules: the transaction-type code (7) is only inferred from the export; confirm it with a test rule first.' };
  // action 8 is true on every exported rule; it is written the same way, not interpreted
  const actions: SheetAction[] = [{ actionType: 0, value: r.action.category }, { actionType: 8, value: true }];
  return { name: r.name, conditions, isAndRule: true, actions };
}

/** Rows for the generator, with the header. Auto-add is removed from every rule, whatever it said. */
export function sheetRows(rules: SheetRule[]): SheetRow[] {
  return [HEADER, ...rules.map((r) => toRow({ ...r, actions: r.actions.filter((a) => a.actionType !== 10) }))];
}
