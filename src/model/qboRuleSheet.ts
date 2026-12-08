// 7C: QuickBooks Online's bank-rule export/import worksheet. One sheet ("Worksheet"), three columns:
// Rule Name | Rule Conditions | Rule Outputs, the last two holding compact JSON with numeric codes.
// Intuit doesn't publish the layout; codes are confirmed by exporting test rules from the sandbox company.
// Unconfirmed and unknown codes are kept exactly as found and never generated or interpreted. Importing replaces every existing rule, and QuickBooks applies the first matching rule in
// list order, so this module also finds duplicates, shadowed rules, broad text and auto-add.
import { type QboRule } from './categoryRules';

export interface SheetCondition { ruleType: number; value: unknown }
export interface SheetAction { actionType: number; value: unknown }
export interface SheetRule { name: string; conditions: SheetCondition[]; isAndRule: boolean; actions: SheetAction[] }
export type SheetRow = [name: string, conditions: string, outputs: string];

export const HEADER: SheetRow = ['Rule Name', 'Rule Conditions', 'Rule Outputs'];
export const SHEET_NAME = 'Worksheet';

/** What each code means. Confirmed ones come from the sandbox export of test rules made for the purpose (7C,
 *  SANDBOX-RUN section C); the rest are only seen in exports and are kept as found, never generated or interpreted. */
export const CONDITION_CODES: Record<number, string> = {
  1: 'Description contains, older form (a live rule with code 1 displays as “Description contains”; never generated, and not assumed to behave exactly like 6)',
  2: 'Amount equals (signed: negative for money out)', 3: 'Amount is greater than (signed as exported)', 4: 'Amount is less than (signed as exported)',
  6: 'Description contains', 8: 'Description doesn’t contain', 13: 'Description is exactly', 10: 'Direction: "-1" money out, "1" money in',
};
export const ACTION_CODES: Record<number, string> = {
  0: 'Category, or the other account of a transfer', 7: 'Transaction type: "26" is Transfer', 8: 'Automatically confirm: true when on, absent when off',
  1: 'Unconfirmed (seen holding bank text; possibly memo)', 5: 'Unconfirmed (seen holding a payee name)', 10: 'Unconfirmed (seen once, true)', 11: 'Unconfirmed (seen as an empty list)',
};
/** Condition codes whose meaning is confirmed, by kind. */
const TEXT_CONTAINS_OLD = 1, TEXT_CONTAINS = 6, TEXT_NOT = 8, TEXT_EXACT = 13, AMOUNT = new Set([2, 3, 4]), DIRECTION = 10;
/** Note: an exported rule does NOT record which bank account it is limited to (a test rule limited to Checking
 *  exported the same as one for all accounts), so a file can't carry that limit either way. */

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
export const autoAdd = (r: SheetRule) => act(r, 8) === true;
/** The text tests a transaction must pass (field → lowercased text). */
const texts = (r: SheetRule) => r.conditions.filter((c) => [1, TEXT_CONTAINS, TEXT_EXACT].includes(c.ruleType)).map((c) => ({ t: c.ruleType, v: norm(c.value) }));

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
  if (!r.isAndRule) return 'it matches when any condition is met (isAndRule false); what such a rule covers isn’t worked out here';
  const u = r.conditions.find((c) => ![TEXT_CONTAINS_OLD, TEXT_CONTAINS, TEXT_NOT, TEXT_EXACT, DIRECTION, ...AMOUNT].includes(c.ruleType));
  if (u) return `condition code ${u.ruleType}${u.ruleType in CONDITION_CODES ? ' isn’t confirmed' : ' isn’t known'}`;
  const d = r.conditions.filter((c) => c.ruleType === 10);
  if (d.length > 1 || d.some((c) => c.value !== '-1' && c.value !== '1')) return 'its direction condition isn’t one of the exported forms';
  if (r.conditions.some((c) => c.ruleType !== DIRECTION && (typeof c.value !== 'string' || !c.value))) return 'a condition has no value';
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
  // each of a's tests must hold for every transaction b catches: a "contains" held by b's contains or exact text;
  // an exact text by the same exact text; anything else (amounts, doesn't contain) only by the identical test in b
  // code 1 is compared only with code 1: that it matches exactly as 6 does isn't confirmed
  const holds = (x: { t: number; v: string }) => x.t === TEXT_CONTAINS_OLD ? bt.some((y) => y.t === TEXT_CONTAINS_OLD && y.v.includes(x.v))
    : x.t === TEXT_CONTAINS ? bt.some((y) => (y.t === TEXT_CONTAINS || y.t === TEXT_EXACT) && y.v.includes(x.v))
    : bt.some((y) => y.t === x.t && y.v === x.v);
  return at.length && at.every(holds) ? 'all' : 'maybe';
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
    if (autoAdd(r)) out.push({ rule: n, kind: 'autoAdd', note: 'Automatically confirm is on: matching transactions are added without review. Generated files turn it off.' });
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

/** A Cabinet Studio rule as a worksheet rule, or why it can't be one: only confirmed codes are written, and
 *  automatic confirm is never set. */
export function sheetRuleOf(r: QboRule): SheetRule | { rejected: string } {
  if (r.bankAccount !== 'All bank accounts') return { rejected: 'The rules file doesn’t record a bank-account limit, so this rule would apply to every account. Set the account in QuickBooks after importing, or leave the rule out.' };
  const conditions: SheetCondition[] = [{ ruleType: DIRECTION, value: '-1' }];
  for (const c of r.conditions) {
    if (c.field === 'Description' && c.op === 'contains') conditions.push({ ruleType: TEXT_CONTAINS, value: c.value });
    else if (c.field === 'Description' && c.op === 'is exactly') conditions.push({ ruleType: TEXT_EXACT, value: c.value });
    else if (c.field === 'Amount') {
      const t = c.op === 'equals' ? 2 : c.op === 'is greater than' ? 3 : c.op === 'is less than' ? 4 : 0;
      if (!t || !/^\d+(\.\d{1,2})?$/.test(c.value)) return { rejected: `“${c.field} ${c.op} ${c.value}” has no confirmed form.` };
      conditions.push({ ruleType: t, value: `-${c.value}` }); // money out is exported negative
    } else return { rejected: `“${c.field} ${c.op}” has no confirmed code.` };
  }
  const actions: SheetAction[] = r.action.type === 'Expense' ? [{ actionType: 0, value: r.action.category }] : [{ actionType: 0, value: r.action.transferAccount }, { actionType: 7, value: '26' }];
  return { name: r.name, conditions, isAndRule: true, actions };
}

/** Rows for the generator, with the header. Automatic confirm (action 8) is removed from every rule, whatever it said. */
export function sheetRows(rules: SheetRule[]): SheetRow[] {
  return [HEADER, ...rules.map((r) => toRow({ ...r, actions: r.actions.filter((a) => a.actionType !== 8) }))];
}

/* ---------- Coverage of bank lines by a rule sheet, in QuickBooks' order (CS-644) ---------- */

export type Match = 'yes' | 'no' | 'maybe';
/**
 * Whether a rule takes a bank line. "maybe" wherever QuickBooks' behavior isn't confirmed: text that
 * matches only when letter case is ignored, code 1 beyond plain containment, unknown codes. Amount tests
 * compare the size of the amount (the UI's "greater than 11.11" is exported as -11.11 for money out).
 * Bank-account limits aren't in the export, so a rule limited to one account may not apply to another:
 * the report says so; it can't tell.
 */
export function sheetMatch(r: SheetRule, line: { description: string; amount: number }): Match {
  const out = line.amount < 0, size = Math.abs(line.amount), d = line.description;
  const one = (c: SheetCondition): Match => {
    const v = String(c.value ?? '');
    switch (c.ruleType) {
      case DIRECTION: return c.value === '-1' ? (out ? 'yes' : 'no') : c.value === '1' ? (out ? 'no' : 'yes') : 'maybe';
      case TEXT_CONTAINS: case TEXT_CONTAINS_OLD: return !v ? 'maybe' : d.includes(v) ? 'yes' : d.toLowerCase().includes(v.toLowerCase()) ? 'maybe' : 'no';
      case TEXT_EXACT: return d === v ? 'yes' : d.toLowerCase() === v.toLowerCase() ? 'maybe' : 'no';
      case TEXT_NOT: return !v ? 'maybe' : d.includes(v) ? 'no' : d.toLowerCase().includes(v.toLowerCase()) ? 'maybe' : 'yes';
      case 2: case 3: case 4: {
        const n = Math.abs(Number(v));
        if (!Number.isFinite(n) || v === '') return 'maybe';
        const cents = Math.round(size * 100), want = Math.round(n * 100);
        return (c.ruleType === 2 ? cents === want : c.ruleType === 3 ? cents > want : cents < want) ? 'yes' : 'no';
      }
      default: return 'maybe';
    }
  };
  const all = r.conditions.map(one);
  if (r.isAndRule) return all.includes('no') ? 'no' : all.every((m) => m === 'yes') ? 'yes' : 'maybe';
  // "Any": the direction is set apart from the conditions in QuickBooks' form, but whether it still binds an
  // any-rule isn't confirmed, so a wrong direction makes the line uncertain, not excluded
  const di = r.conditions.findIndex((c) => c.ruleType === DIRECTION);
  const rest = all.filter((_, i) => i !== di), dm = di < 0 ? 'yes' : all[di];
  const any: Match = rest.includes('yes') ? 'yes' : rest.length && rest.every((m) => m === 'no') ? 'no' : 'maybe';
  return any === 'no' ? 'no' : dm === 'yes' ? any : 'maybe';
}

export interface LineCoverage { status: 'rule' | 'uncertain' | 'none'; rule?: number; candidates?: number[] }
/**
 * Which rule QuickBooks would apply to each line: the first rule (1 = first under the header) that takes it.
 * A "maybe" before the first certain match makes the line uncertain (listing the candidates), never guessed.
 */
export function lineCoverage(rules: SheetRule[], line: { description: string; amount: number }): LineCoverage {
  const maybe: number[] = [];
  for (let i = 0; i < rules.length; i++) {
    const m = sheetMatch(rules[i], line);
    if (m === 'yes') return maybe.length ? { status: 'uncertain', candidates: [...maybe, i + 1] } : { status: 'rule', rule: i + 1 };
    if (m === 'maybe') maybe.push(i + 1);
  }
  return maybe.length ? { status: 'uncertain', candidates: maybe } : { status: 'none' };
}
