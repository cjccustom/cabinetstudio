// The Business tab, for a one-person shop: the financial baseline from QuickBooks, the new shop and
// CNC planned as scenarios, where the owner's hours go (and the CNC's), the sales pipeline, and
// manufacturing-only orders. Nothing here writes to QuickBooks or changes a job's pricing.
import { useEffect, useMemo, useState } from 'react';
import { downloadText, saveBaseline, saveOrder, saveOwner, saveRun, saveScenario, deleteOrder, deleteRun, deleteScenario, startShop, useShop, jobHours } from '../shop/shop';
import { decide, mergeImport, newReview, readExpenseJson, reviewCsv, reviewQueue, standingWarnings, type ExpenseRead, type ReviewDecision } from '../model/expenseReview';
import { deleteExpenses, saveExpenses, startExpenses, useExpenses } from '../shop/expenseStore';
import { deleteBankRules, saveBankRules, startBankRules, useBankRules } from '../shop/bankRulesStore';
import { addLines, classifyPending, coverage, merchantKey, parseBankCsv } from '../model/bankFeed';
import { describeRule, qboRules, qboRulesCsv, type CategoryRule } from '../model/categoryRules';
import { accountClassLabel, accountsOf, baselineReport, monthsFrom, parsePlCsv, readBaselineJson, guessClass, type AccountClass, type Baseline, type PlByMonth } from '../model/finance';
import { newScenario, runScenario, type Scenario } from '../model/expansion';
import { activityKind, activityLabel, benchmarks, cncProjection, ownerHoursLeft, ownerOf, timeBreakdown, type OwnerActivity } from '../model/ownerTime';
import { LOST_REASONS, PROJECT_TYPES, pipelineReport, presentationEffect, type Lead, type LeadRow } from '../model/pipeline';
import { advance, newItem, newOrder, orderKindLabel, orderLead, orderStatusLabel, priceOrder, repeatOrder, type OrderKind, type ProductionOrder } from '../model/production';
import { defaultCosts, overheadRate, overheadSet } from '../model/ledger';
import { uid } from '../model/defaults';
import { Section } from './fields';
import { DayCheck } from './DayCheck';
import { checkDay, trackingCompleteness } from '../model/reconcile';
import { PERIOD_LABELS, periodReport } from '../model/ownerTime';
import { SHOP_JOB, activitiesNow } from '../shop/clockSync';

const money = (v: number) => (Number.isFinite(v) ? `$${Math.round(v).toLocaleString('en-US')}` : '—');
const pct = (v: number) => `${Math.round(v * 100)}%`;
const today = () => new Date().toISOString().slice(0, 10);
const num = (s: string) => { const v = parseFloat(s.replace(/[$,]/g, '')); return Number.isFinite(v) ? v : 0; };
const PARTS = [['baseline', 'Financial baseline'], ['expenses', 'Expense review'], ['bankrules', 'Bank rules'], ['expansion', 'New shop and CNC'], ['time', 'Owner’s time and the CNC'], ['pipeline', 'Sales pipeline'], ['orders', 'Manufacturing orders']] as const;
type Part = (typeof PARTS)[number][0];
const PART_KEY = 'cabinet-studio.biz.part.v1';

function NumIn({ label, value, onSave, step }: { label: string; value: number; onSave: (v: number) => void; step?: string }) {
  return <label>{label} <input inputMode="decimal" step={step} defaultValue={value || ''} key={value} onBlur={(e) => { const v = num(e.target.value); if (v !== value) onSave(v); }} /></label>;
}

export function BizSide() {
  const [part, setPart] = useState<Part>(() => { try { return (localStorage.getItem(PART_KEY) as Part) || 'baseline'; } catch { return 'baseline'; } });
  useEffect(() => { void startShop(); }, []);
  const go = (p: Part) => { setPart(p); try { localStorage.setItem(PART_KEY, p); } catch { /* this device only */ } window.dispatchEvent(new Event('biz-part')); };
  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Business">
          {/* W6 (UX-30): a list down the left, the page on screen marked, instead of centered links */}
          <nav className="side-nav" aria-label="Planning and books">{PARTS.map(([id, label]) => <button key={id} className={part === id ? 'on' : ''} aria-pressed={part === id} aria-current={part === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>)}</nav>
          <p className="hint">QuickBooks stays the books of record: figures come in from its reports, and nothing here writes to it.</p>
        </Section>
        <OwnerSettingsPanel />
      </div>
    </aside>
  );
}

function OwnerSettingsPanel() {
  const owner = useShop((s) => s.owner);
  const o = ownerOf(owner);
  const put = (patch: Partial<typeof o>) => void saveOwner({ ...owner, ...patch });
  return (
    <Section title="The owner">
      <div className="grid2">
        <NumIn label="Hours worked a week" value={o.hoursPerWeek} onSave={(v) => v > 0 && put({ hoursPerWeek: v })} />
        <NumIn label="Non-production hours a week" value={o.nonProductionPerWeek} onSave={(v) => put({ nonProductionPerWeek: v })} />
        <NumIn label="CNC hours a week" value={o.machineHoursPerWeek} onSave={(v) => put({ machineHoursPerWeek: v })} />
        <NumIn label="CNC minutes a sheet" value={o.minutesPerSheet} onSave={(v) => v > 0 && put({ minutesPerSheet: v })} />
        <NumIn label="Share of a run attended (0–1)" value={o.attendedShare} step="0.05" onSave={(v) => put({ attendedShare: Math.min(1, Math.max(0, v)) })} />
        <label>CNC in use since <input type="date" defaultValue={o.cncSince ?? ''} onBlur={(e) => put({ cncSince: e.target.value || undefined })} /></label>
        <NumIn label="Cash on hand" value={o.cash?.amount ?? 0} onSave={(v) => put({ cash: { amount: v, asOf: today() } })} />
        <NumIn label="Revenue needed a month" value={o.targetRevenuePerMonth ?? 0} onSave={(v) => put({ targetRevenuePerMonth: v || undefined })} />
      </div>
      {o.cash && <p className="hint">Cash as of {o.cash.asOf}.</p>}
      <p className="hint">Selling, estimating, buying and the books come out of the hours worked before any production is planned. Once the clock has a month of hours, it decides the split.</p>
    </Section>
  );
}

export function BizMain() {
  const [part, setPart] = useState<Part>(() => { try { return (localStorage.getItem(PART_KEY) as Part) || 'baseline'; } catch { return 'baseline'; } });
  useEffect(() => { const read = () => { try { setPart((localStorage.getItem(PART_KEY) as Part) || 'baseline'); } catch { /* */ } }; window.addEventListener('biz-part', read); return () => window.removeEventListener('biz-part', read); }, []);
  return (
    <main className="stage job-stage dash-stage">
      <h2>{PARTS.find((x) => x[0] === part)?.[1]}</h2>
      {part === 'baseline' ? <BaselinePart /> : part === 'expenses' ? <ExpenseReviewPart /> : part === 'bankrules' ? <BankRulesPart /> : part === 'expansion' ? <ExpansionPart /> : part === 'time' ? <TimePart /> : part === 'pipeline' ? <PipelinePart /> : <OrdersPart />}
    </main>
  );
}

/* ---------- Bank rules: the pending bank feed and the rules that will categorize it in QuickBooks (kept on this computer only) ---------- */

function BankRulesPart() {
  const { data, error } = useBankRules();
  useEffect(() => { startBankRules(); }, []);
  const [account, setAccount] = useState('');
  const [msg, setMsg] = useState<{ text: string; problems?: string[] } | null>(null);
  const [draft, setDraft] = useState<{ from: string; payee: string; exact: boolean; min: string; max: string; account: string } | null>(null);
  const rows = useMemo(() => classifyPending(data.pending, data.rules, data.own), [data]);
  const cov = useMemo(() => coverage(rows), [rows]);
  const out = useMemo(() => qboRules(data.rules), [data.rules]);
  const known = useMemo(() => [...new Set(data.rules.flatMap((r) => (r.action.kind === 'account' ? [r.action.account] : [])))].sort(), [data.rules]);
  const save = (d: typeof data) => saveBankRules(d);
  const read = async (f: File) => {
    try {
      const parsed = parseBankCsv(await f.text(), account);
      const r = addLines(data.pending, parsed, f.name);
      if (save({ ...data, pending: r.review })) setMsg({ text: `${f.name}: ${r.imp.read} lines read, ${r.imp.added} new, ${r.imp.already} already here.`, problems: r.imp.problems });
    } catch (e) { setMsg({ text: (e as Error).message }); }
  };
  const addRule = () => {
    if (!draft) return;
    const min = draft.min.trim() ? Number(draft.min) : undefined, max = draft.max.trim() ? Number(draft.max) : undefined;
    if (!draft.payee.trim() || !draft.account.trim() || (min != null && !Number.isFinite(min)) || (max != null && !Number.isFinite(max))) { setMsg({ text: 'A rule needs merchant text, an account, and amounts as numbers (or blank).' }); return; }
    const r: CategoryRule = { id: `r${Date.now().toString(36)}`, payee: draft.payee.trim(), payeeExact: draft.exact, ...(min != null ? { min } : {}), ...(max != null ? { max } : {}), action: { kind: 'account', account: draft.account.trim() }, approved: true, createdAt: Date.now() };
    if (save({ ...data, rules: [...data.rules, r] })) { setDraft(null); setMsg({ text: `Rule added: ${describeRule(r)}.` }); }
  };
  const money2 = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`;
  return (
    <>
      <Section title="Pending bank-feed transactions">
        <p className="hint">Download the transactions still <b>For review</b> from your bank or card’s website as a CSV (date, description, amount, or debit and credit), and open it here for the account it’s from. Nothing is posted from here and no expense is created: the rules below go into QuickBooks as <b>bank rules</b>, and QuickBooks categorizes the feed, with you confirming each one.</p>
        <p className="hint"><b>Private:</b> kept in this browser on this computer only.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        <p className="hint">Account: <input aria-label="Bank or card account the file is from" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="e.g. Business Checking" /> <input type="file" aria-label="Bank statement CSV" accept=".csv,text/csv" disabled={!account.trim()} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} /></p>
        {msg && <div className="hint" role="status">{msg.text}{msg.problems?.length ? <ul>{msg.problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}</ul> : null}</div>}
        {cov.outflows > 0 && <p className="hint"><b>{cov.covered} of {cov.outflows}</b> money-out lines are caught by a rule (or are transfers, payments or financing); {cov.uncovered.length} {cov.uncovered.length === 1 ? 'isn’t' : 'aren’t'} yet.</p>}
      </Section>
      {rows.length > 0 && (
        <Section title="What the rules would do">
          <table className="doc-table">
            <thead><tr><th>Date</th><th>Description</th><th className="num">Amount</th><th>Account</th><th>Would go to</th><th /></tr></thead>
            <tbody>{rows.filter((r) => !r.moneyIn).slice(0, 300).map((r) => (
              <tr key={r.line.id}>
                <td>{r.line.date}</td><td>{r.line.description}</td><td className="num">{money2(r.line.amount)}</td><td className="muted">{r.line.account}</td>
                <td>{r.cls.kind === 'rule' ? <b>{r.cls.account}</b> : r.cls.kind === 'none' || r.cls.kind === 'history' ? <span className="muted">No rule</span> : <span className="warn">{r.cls.kind}: {r.cls.basis}</span>}</td>
                <td>{(r.cls.kind === 'none' || r.cls.kind === 'history') && <button className="mini" onClick={() => setDraft({ from: r.line.id, payee: merchantKey(r.line.description), exact: false, min: '', max: '', account: r.cls.account ?? '' })}>Make a rule</button>}</td>
              </tr>
            ))}</tbody>
          </table>
          {draft && (
            <div className="grid3">
              <label>Description contains <input aria-label="Rule merchant text" value={draft.payee} onChange={(e) => setDraft({ ...draft, payee: e.target.value })} /></label>
              <label><input type="checkbox" checked={draft.exact} onChange={(e) => setDraft({ ...draft, exact: e.target.checked })} /> Is exactly (not contains)</label>
              <label>Account <input aria-label="Rule account" list="rule-accounts" value={draft.account} onChange={(e) => setDraft({ ...draft, account: e.target.value })} /><datalist id="rule-accounts">{known.map((a) => <option key={a} value={a} />)}</datalist></label>
              <label>Amount from (optional) <input inputMode="decimal" value={draft.min} onChange={(e) => setDraft({ ...draft, min: e.target.value })} /></label>
              <label>Amount to (optional) <input inputMode="decimal" value={draft.max} onChange={(e) => setDraft({ ...draft, max: e.target.value })} /></label>
              <div className="order-actions"><button className="mini primary" onClick={addRule}>Add the rule</button><button className="mini" onClick={() => setDraft(null)}>Cancel</button></div>
            </div>
          )}
        </Section>
      )}
      <Section title={`Rules (${data.rules.length})`}>
        {data.rules.length ? <table className="doc-table"><tbody>{data.rules.map((r) => <tr key={r.id}><td>{describeRule(r)}</td><td className="num">{cov.byRule[r.id] ?? 0} pending</td><td><button className="mini" onClick={() => save({ ...data, rules: data.rules.filter((x) => x.id !== r.id) })}>Remove</button></td></tr>)}</tbody></table> : <p className="hint">No rules yet: make them from the pending lines above.</p>}
        <h4>For QuickBooks</h4>
        <p className="hint">{out.rules.length} rule{out.rules.length === 1 ? '' : 's'} ready, in the order QuickBooks should hold them (it applies the first match, one rule per transaction). Enter them under Banking → Rules → New rule, exactly as listed, with auto-add off. QuickBooks’ rule import replaces all existing rules and its file layout isn’t published, so an import file is made only once it’s matched to a file exported from your company.</p>
        {out.rejected.length > 0 && <div className="warn">Not exported (fix these first):<ul>{out.rejected.map((x) => <li key={x.ruleId}>{x.rule}: {x.why}</li>)}</ul></div>}
        <button className="mini" disabled={!out.rules.length} onClick={() => void downloadText(`QuickBooks bank rules ${new Date().toISOString().slice(0, 10)}.csv`, qboRulesCsv(out.rules), 'text/csv')}>Save the rules worksheet (CSV)</button>{' '}
        <button className="mini" onClick={() => { if (window.confirm('Delete the rules and pending lines from this computer?')) deleteBankRules(); }}>Delete from this computer</button>
      </Section>
    </>
  );
}

/* ---------- Expense review (read-only: suggestions to act on by hand in QuickBooks; kept on this computer only) ---------- */

const cents = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function ExpenseReviewPart() {
  const { review: rv, error, notice } = useExpenses();
  useEffect(() => { startExpenses(); }, []);
  const [company, setCompany] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [msg, setMsg] = useState<{ text: string; problems?: string[] } | null>(null);
  const [held, setHeld] = useState<{ read: ExpenseRead; ids: string[] } | null>(null);
  const queue = useMemo(() => (rv ? reviewQueue(rv) : []), [rv]);
  const known = useMemo(() => [...new Set(Object.values(rv?.items ?? {}).flatMap((x) => x.accounts))].filter((a) => !/uncategori[sz]ed|ask my accountant|suspense/i.test(a) && a !== 'Items').sort(), [rv]);
  const keep = (read: ExpenseRead, useFileVersion: boolean) => {
    if (!rv) return;
    const r = mergeImport(rv, read, { confirmedCompany: confirmed, useFileVersion });
    setConfirmed(false);
    if (!r.imp) { setMsg({ text: 'This file wasn’t opened. Nothing in the review changed:', problems: r.problems }); return; }
    if (!saveExpenses(r.review)) return;
    setMsg({ text: `${read.start} to ${read.end}: ${r.imp.readCount} purchases, ${cents(r.imp.readTotal)}, agree with what the connector reported. ${r.imp.added} new${r.imp.updated ? `, ${r.imp.updated} replaced with the file’s version (their decisions cleared: ${r.imp.invalidated})` : ''}.`, problems: r.warnings });
    setHeld(!useFileVersion && r.imp.held ? { read, ids: r.changed } : null);
  };
  const read = async (f: File) => {
    setHeld(null);
    try { keep(readExpenseJson(await f.text()), false); } catch (e) { setMsg({ text: (e as Error).message }); }
    // Each file is confirmed on its own, opened or not
    setConfirmed(false);
  };
  const choose = (id: string, d: ReviewDecision) => { if (rv) { try { saveExpenses(decide(rv, id, { ...d, at: Date.now() })); } catch (e) { setMsg({ text: (e as Error).message }); } } };
  return (
    <>
      <Section title="Uncategorized purchases from QuickBooks">
        <p className="hint">Ask the financial connector for <b>expense_transactions</b> over a period and save the result as a .json file, then open it here. These are <b>posted</b> purchases (expenses, checks, card charges) sitting in an uncategorized account. Bank-feed lines still <b>For review</b> in QuickBooks aren’t posted and aren’t available to the connector, so they aren’t here. Nothing here changes QuickBooks: recategorize by hand there.</p>
        <p className="hint"><b>Private:</b> the review is kept in this browser on this computer only. It isn’t saved to the shop’s shared data, synced or uploaded anywhere.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        {notice && !rv && <p className="hint">{notice}</p>}
        {!rv ? (
          <p className="hint">One review holds one company’s purchases. Company: <input aria-label="Company this review is for" value={company} onChange={(e) => setCompany(e.target.value)} /> <button className="mini" disabled={!company.trim()} onClick={() => saveExpenses(newReview(company))}>Start the review</button></p>
        ) : (
          <>
            <p className="hint">Company: <b>{rv.workspace.company}</b>. <label><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> The next file is from {rv.workspace.company}</label></p>
            <input type="file" aria-label="Financial connector expense_transactions (JSON)" accept=".json,application/json" disabled={!confirmed} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
          </>
        )}
        {msg && <div className="hint" role="status">{msg.text}{msg.problems?.length ? <ul>{msg.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}</div>}
        {held && <p className="warn">{held.ids.length} purchase{held.ids.length > 1 ? 's' : ''} in this file differ from what’s here ({held.ids.slice(0, 5).join(', ')}{held.ids.length > 5 ? '…' : ''}) and were kept as before: the file may be older. <button className="mini" disabled={!confirmed} onClick={() => keep(held.read, true)}>Use this file’s version (tick the company again first)</button></p>}
        {rv && <p className="hint">{Object.keys(rv.items).length} purchases kept from {rv.imports.length} import{rv.imports.length === 1 ? '' : 's'}{rv.imports.length ? ` (${rv.imports.map((i) => `${i.start} to ${i.end}`).join(', ')})` : ''}. Transactions as posted, not an accrual or cash report; not the complete books, and not any job’s profit.</p>}
        {rv && standingWarnings(rv).map((w) => <p key={w} className="warn">{w}</p>)}
      </Section>
      {rv && (
        <Section title={`To review: ${queue.filter((q) => !q.split && q.decision.status === 'open').length} of ${queue.length}`}>
          {queue.length ? (
            <table className="doc-table">
              <thead><tr><th>Date</th><th>Payee</th><th className="num">Amount</th><th>Now in</th><th>Suggested</th><th>Account to use in QuickBooks</th><th>QuickBooks id</th></tr></thead>
              <tbody>{queue.map((q) => (
                <tr key={q.item.sourceId}>
                  <td>{q.item.date}</td>
                  <td>{q.item.payee ?? '—'}{q.item.memo ? <div className="muted">{q.item.memo}</div> : null}{q.duplicates.length ? <div className="warn">Possible duplicate of {q.duplicates.join(', ')}</div> : null}</td>
                  <td className="num">{cents(q.item.amount)}</td>
                  <td>{q.item.accounts.join('; ') || 'No account'}</td>
                  <td>{q.suggestion ? <><b>{q.suggestion.account}</b><div className="muted">{q.suggestion.basis}</div></> : <span className="muted">{q.split ? '—' : 'No earlier history to go on'}</span>}</td>
                  <td>
                    {q.split ? <span className="warn">Split across accounts: review each line in QuickBooks</span> : (
                      <select aria-label={`Account for ${q.item.sourceId}`} value={q.decision.status === 'skip' ? '__skip' : q.decision.account ?? ''} onChange={(e) => choose(q.item.sourceId, e.target.value === '__skip' ? { status: 'skip' } : e.target.value ? { status: 'chosen', account: e.target.value } : { status: 'open' })}>
                        <option value="">Not decided</option>
                        {q.suggestion && !known.includes(q.suggestion.account) && <option value={q.suggestion.account}>{q.suggestion.account}</option>}
                        {known.map((a) => <option key={a} value={a}>{a}{q.suggestion?.account === a ? ' (suggested)' : ''}</option>)}
                        <option value="__skip">Leave it</option>
                      </select>
                    )}
                  </td>
                  <td className="muted">{q.item.sourceId}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="hint">Nothing uncategorized in what’s been opened.</p>}
          <p className="hint">A suggestion is the account the same payee’s earlier purchases were posted to; with no history, or a tie, there isn’t one. A purchase that changes in a later file loses its decision.</p>
          <button className="mini" disabled={!queue.length} onClick={() => void downloadText(`expense review ${new Date().toISOString().slice(0, 10)}.csv`, reviewCsv(queue), 'text/csv')}>Save the worklist (CSV)</button>{' '}
          <button className="mini" onClick={() => { if (window.confirm(`Delete the expense review for ${rv.workspace.company} from this computer? This can’t be undone.`)) { deleteExpenses(); setMsg(null); setHeld(null); } }}>Delete the review from this computer</button>
        </Section>
      )}
    </>
  );
}

/* ---------- Financial baseline ---------- */

function BaselinePart() {
  const bl = useShop((s) => s.baseline);
  const summaries = useShop((s) => s.summaries);
  const [pending, setPending] = useState<{ pl: PlByMonth; dist: Record<string, number>; source: Baseline['source'] } | null>(null);
  const [msg, setMsg] = useState('');
  const [classes, setClasses] = useState<Record<string, AccountClass>>({});
  useEffect(() => { setClasses(bl?.classes ?? {}); }, [bl]);
  const projects = Object.values(summaries).map((s) => s.soldTotal ?? 0).filter((v) => v > 0);
  const report = useMemo(() => (bl ? baselineReport(bl.months, projects) : null), [bl, summaries]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = async (f: File) => {
    try {
      const text = await f.text();
      if (/\.json$/i.test(f.name) || text.trim().startsWith('{')) { const j = readBaselineJson(text); setPending({ pl: j.pl, dist: j.distributions, source: 'connector' }); }
      else setPending({ pl: parsePlCsv(text), dist: {}, source: 'csv' });
      setMsg('');
    } catch (e) { setMsg((e as Error).message); }
  };
  const keep = (pl: PlByMonth, dist: Record<string, number>, source: Baseline['source'], cls: Record<string, AccountClass>) => {
    const months = monthsFrom(pl, cls, dist);
    // Distributions typed in earlier are kept for months the new figures don't carry them for
    for (const m of months) if (!m.distributions) m.distributions = bl?.months.find((x) => x.month === m.month)?.distributions ?? 0;
    void saveBaseline({ source, importedAt: Date.now(), months, classes: cls, accounts: accountsOf(pl), pl, ...(bl?.basis ? { basis: bl.basis } : {}) });
    setPending(null); setMsg(`Kept ${months.length} months.`);
  };
  const accounts = pending ? accountsOf(pending.pl) : bl?.accounts ?? [];
  return (
    <>
      <Section title="Figures from QuickBooks">
        <p className="hint">In QuickBooks: Reports → Profit and Loss, pick the dates (two years or more), Display columns by <b>Months</b>, then Export to CSV. Or the financial connector’s monthly baseline, saved as a .json file.</p>
        <input type="file" aria-label="QuickBooks Profit and Loss export (CSV or JSON)" accept=".csv,.json,text/csv,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
        {msg && <p className="hint">{msg}</p>}
        {bl && <p className="hint">{bl.months.length} months kept ({bl.months[0]?.month} to {bl.months[bl.months.length - 1]?.month}), from {bl.source === 'csv' ? 'a QuickBooks export' : bl.source === 'connector' ? 'the financial connector' : 'figures typed in'} on {new Date(bl.importedAt).toLocaleDateString('en-US')}.</p>}
      </Section>
      {accounts.length > 0 && (
        <Section title={pending ? 'Check how each account counts, then keep' : 'How each account counts'}>
          <table className="doc-table">
            <thead><tr><th>Account</th><th className="num">Total</th><th>Counts as</th></tr></thead>
            <tbody>{accounts.map((a) => <tr key={a.key}><td>{a.group ? <span className="muted">{a.group} / </span> : null}{a.account}</td><td className="num">{money(a.total)}</td><td><select value={classes[a.key] ?? guessClass(a)} onChange={(e) => setClasses({ ...classes, [a.key]: e.target.value as AccountClass })}>{(Object.keys(accountClassLabel) as AccountClass[]).map((k) => <option key={k} value={k}>{accountClassLabel[k]}</option>)}</select></td></tr>)}</tbody>
          </table>
          <p className="hint">Owner’s W-2 wages are an expense. Distributions and draws aren’t (they’re equity), so they don’t appear here; they come from the financial connector, or type them in below.</p>
          <div className="order-actions">
            {pending ? <><button className="primary" onClick={() => keep(pending.pl, pending.dist, pending.source, classes)}>Keep these figures</button><button className="mini" onClick={() => setPending(null)}>Cancel</button></>
              : bl?.pl && <button className="mini" disabled={JSON.stringify(classes) === JSON.stringify(bl.classes)} onClick={() => { const d = Object.fromEntries(bl.months.map((m) => [m.month, m.distributions])); void saveBaseline({ ...bl, classes, months: monthsFrom(bl.pl!, classes, d) }); }}>Apply the changes</button>}
          </div>
        </Section>
      )}
      {report && bl && (
        <>
          <div className="dash-cards">
            <div className="qs-card"><span className="qs-label">Revenue a month</span><span className="qs-num">{money(report.avg.revenue)}</span><span className="muted">last {Math.min(12, report.months.length)} months</span></div>
            <div className="qs-card"><span className="qs-label">Gross margin</span><span className="qs-num">{pct(report.grossMargin)}</span><span className="muted">after job costs</span></div>
            <div className="qs-card"><span className="qs-label">Break-even a month</span><span className="qs-num">{money(report.breakEvenWithOwner)}</span><span className="muted">with the owner’s W-2 pay; {money(report.breakEven)} without</span></div>
            <div className="qs-card"><span className="qs-label">Average project</span><span className="qs-num">{report.avgProject ? money(report.avgProject.value) : '—'}</span><span className="muted">{report.avgProject ? `${report.avgProject.count} sold jobs` : 'no sold jobs summarized'}</span></div>
          </div>
          {report.notes.length > 0 && <ul className="qa-list">{report.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          <Section title="By year">
            <table className="doc-table">
              <thead><tr><th>Year</th><th className="num">Revenue</th><th className="num">Gross profit</th><th className="num">Operating exp.</th><th className="num">Before the owner</th><th className="num">Owner W-2</th><th className="num">Net profit</th><th className="num">Distributions</th><th className="num">Cash</th></tr></thead>
              <tbody>{report.years.map((y) => <tr key={y.year}><td>{y.year}{y.monthsCounted < 12 ? <span className="muted"> ({y.monthsCounted} mo)</span> : null}</td><td className="num">{money(y.revenue)}</td><td className="num">{money(y.grossProfit)}</td><td className="num">{money(y.opex + y.depreciation + y.interest)}</td><td className="num">{money(y.profitBeforeOwner)}</td><td className="num">{money(y.ownerWages + y.ownerPayrollTax)}</td><td className="num">{money(y.netProfit)}</td><td className="num">{money(y.distributions)}</td><td className="num">{money(y.cash)}{y.cashEstimated ? '*' : ''}</td></tr>)}</tbody>
            </table>
            <p className="hint">Before the owner: what the business made before paying its owner anything. Net profit: after the owner’s W-2 wages and payroll taxes. Distributions: cash to the owner on top, out of profit. *Estimated cash (net profit plus depreciation less distributions; loan payments and equipment aren’t in it).</p>
          </Section>
          <Section title="Month by month">
            <table className="doc-table">
              <thead><tr><th>Month</th><th className="num">Revenue</th><th className="num">Gross margin</th><th className="num">Net profit</th><th className="num">Distributions</th></tr></thead>
              <tbody>{report.months.slice(-24).map((m) => <tr key={m.month}><td>{m.month}</td><td className="num">{money(m.revenue)}</td><td className="num">{pct(m.grossMargin)}</td><td className={`num${m.netProfit < 0 ? ' warn-text' : ''}`}>{money(m.netProfit)}</td><td className="num"><input inputMode="decimal" className="cell-in" defaultValue={m.distributions || ''} onBlur={(e) => { const v = num(e.target.value); if (v !== m.distributions) void saveBaseline({ ...bl, months: bl.months.map((x) => (x.month === m.month ? { ...x, distributions: v } : x)) }); }} /></td></tr>)}</tbody>
            </table>
          </Section>
          <Section title="Seasons">
            <div className="season">{report.seasonality.map((s) => <div key={s.month} className="season-bar" title={`${s.label}: ${s.index}× the average month (${s.years} year${s.years === 1 ? '' : 's'})`}><span style={{ height: `${Math.min(100, s.index * 50)}%` }} /><em>{s.label}</em></div>)}</div>
            <p className="hint">Each month’s revenue against the average month (the middle line is average).</p>
          </Section>
        </>
      )}
    </>
  );
}

/* ---------- New shop and CNC ---------- */

function ExpansionPart() {
  const scenarios = useShop((s) => s.scenarios);
  const bl = useShop((s) => s.baseline);
  const owner = ownerOf(useShop((s) => s.owner));
  const list = Object.values(scenarios);
  const [openId, setOpenId] = useState<string | null>(list[0]?.id ?? null);
  const sc = openId ? scenarios[openId] : undefined;
  const add = () => {
    const r = bl ? baselineReport(bl.months) : null;
    const s = newScenario(uid('scn'), r ? { revenue: Math.round(r.avg.revenue), grossMarginPct: Math.round(r.grossMargin * 100), fixedMonthly: Math.round(r.fixedMonthly), ownerPay: Math.round(r.avg.ownerWages + r.avg.ownerPayrollTax) } : undefined);
    s.capacity.ownerHoursPerMonth = Math.round(owner.hoursPerWeek * 4.33);
    const avgP = Object.values(useShop.getState().summaries).map((x) => x.soldTotal ?? 0).filter((v) => v > 0);
    const ap = avgP.length ? Math.round(avgP.reduce((t, v) => t + v, 0) / avgP.length) : 0;
    for (const k of ['conservative', 'expected', 'optimistic'] as const) s.cases[k].avgProjectValue = ap;
    void saveScenario(s); setOpenId(s.id);
  };
  return (
    <>
      <div className="order-actions">
        {list.map((s) => <button key={s.id} className={`mini${s.id === openId ? ' on' : ''}`} onClick={() => setOpenId(s.id)}>{s.name}</button>)}
        <button className="mini" onClick={add}>New scenario</button>
        {sc && <button className="mini" onClick={() => void saveScenario({ ...sc, id: uid('scn'), name: `${sc.name} (copy)` })}>Copy</button>}
        {sc && <button className="mini" onClick={() => { if (confirm(`Delete “${sc.name}”?`)) { void deleteScenario(sc.id); setOpenId(null); } }}>Delete</button>}
      </div>
      {!sc ? <p className="hint">A scenario sets out the new shop: the CNC and other equipment, what it costs each month, the loan, and what the business sells in a conservative, an expected and an optimistic case. Today’s figures come from the financial baseline when there is one.</p> : <ScenarioEdit s={sc} />}
    </>
  );
}

function ScenarioEdit({ s }: { s: Scenario }) {
  const put = (patch: Partial<Scenario>) => void saveScenario({ ...s, ...patch });
  const r = useMemo(() => runScenario(s), [s]);
  const mo = (k: keyof Scenario['monthly'], label: string) => <NumIn label={label} value={s.monthly[k]} onSave={(v) => put({ monthly: { ...s.monthly, [k]: v } })} />;
  return (
    <>
      <Section title="The scenario">
        <div className="grid3">
          <label>Name <input defaultValue={s.name} onBlur={(e) => e.target.value && put({ name: e.target.value })} /></label>
          <label>Starts <input type="month" defaultValue={s.start} onBlur={(e) => e.target.value && put({ start: e.target.value })} /></label>
          <NumIn label="Working capital" value={s.workingCapital} onSave={(v) => put({ workingCapital: v })} />
        </div>
        <h4>Equipment and build-out (one time)</h4>
        <table className="doc-table">
          <thead><tr><th>What</th><th className="num">Cost</th><th className="num">Years</th><th>Financed</th><th /></tr></thead>
          <tbody>{s.capex.map((c, i) => {
            const set = (patch: Partial<typeof c>) => put({ capex: s.capex.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            return <tr key={c.id}><td><input defaultValue={c.label} onBlur={(e) => set({ label: e.target.value })} /></td><td className="num"><input inputMode="decimal" className="cell-in" defaultValue={c.amount || ''} onBlur={(e) => set({ amount: num(e.target.value) })} /></td><td className="num"><input inputMode="decimal" className="cell-in" defaultValue={c.lifeYears} onBlur={(e) => set({ lifeYears: Math.max(1, num(e.target.value)) })} /></td><td><input type="checkbox" checked={c.financed} onChange={(e) => set({ financed: e.target.checked })} /></td><td><button className="mini" onClick={() => put({ capex: s.capex.filter((_, j) => j !== i) })}>×</button></td></tr>;
          })}</tbody>
        </table>
        <button className="mini" onClick={() => put({ capex: [...s.capex, { id: uid('cap'), label: 'Equipment', amount: 0, lifeYears: 7, financed: false }] })}>Add an item</button>
        <h4>Loan</h4>
        <div className="grid3">
          <NumIn label="Amount" value={s.loan?.principal ?? 0} onSave={(v) => put({ loan: v ? { principal: v, ratePct: s.loan?.ratePct ?? 8, termMonths: s.loan?.termMonths ?? 60 } : null })} />
          <NumIn label="Rate, %" value={s.loan?.ratePct ?? 0} onSave={(v) => s.loan && put({ loan: { ...s.loan, ratePct: v } })} />
          <NumIn label="Months" value={s.loan?.termMonths ?? 0} onSave={(v) => s.loan && v > 0 && put({ loan: { ...s.loan, termMonths: Math.round(v) } })} />
        </div>
        <h4>Added each month</h4>
        <div className="grid3">{mo('occupancy', 'Rent or mortgage')}{mo('utilities', 'Utilities')}{mo('insurance', 'Insurance')}{mo('marketing', 'Marketing')}{mo('maintenance', 'Maintenance')}{mo('software', 'Software (CAD/CAM)')}{mo('other', 'Other')}
          <NumIn label="Tooling, $ a CNC hour" value={s.toolingPerCncHour} onSave={(v) => put({ toolingPerCncHour: v })} />
          <NumIn label="Consumables, $ a CNC hour" value={s.consumablesPerCncHour} onSave={(v) => put({ consumablesPerCncHour: v })} />
        </div>
        <h4>Today’s business, a month</h4>
        <div className="grid3">
          <NumIn label="Revenue" value={s.base.revenue} onSave={(v) => put({ base: { ...s.base, revenue: v } })} />
          <NumIn label="Gross margin, %" value={s.base.grossMarginPct} onSave={(v) => put({ base: { ...s.base, grossMarginPct: v } })} />
          <NumIn label="Fixed costs" value={s.base.fixedMonthly} onSave={(v) => put({ base: { ...s.base, fixedMonthly: v } })} />
          <NumIn label="Owner’s W-2 pay" value={s.base.ownerPay} onSave={(v) => put({ base: { ...s.base, ownerPay: v } })} />
        </div>
        <h4>The owner’s capacity</h4>
        <div className="grid3">
          <NumIn label="Owner hours a month" value={s.capacity.ownerHoursPerMonth} onSave={(v) => put({ capacity: { ...s.capacity, ownerHoursPerMonth: v } })} />
          <NumIn label="Production share now (0–1)" value={s.capacity.productionShareBefore} step="0.05" onSave={(v) => put({ capacity: { ...s.capacity, productionShareBefore: v } })} />
          <NumIn label="Production share with the CNC" value={s.capacity.productionShareAfter} step="0.05" onSave={(v) => put({ capacity: { ...s.capacity, productionShareAfter: v } })} />
          <NumIn label="Revenue a production hour now" value={s.capacity.revenuePerProductionHourBefore} onSave={(v) => put({ capacity: { ...s.capacity, revenuePerProductionHourBefore: v } })} />
          <NumIn label="…with the CNC" value={s.capacity.revenuePerProductionHourAfter} onSave={(v) => put({ capacity: { ...s.capacity, revenuePerProductionHourAfter: v } })} />
          <NumIn label="CNC hours a month (expected)" value={s.capacity.cncHoursPerMonth} onSave={(v) => put({ capacity: { ...s.capacity, cncHoursPerMonth: v } })} />
        </div>
        <h4>Sales in each case</h4>
        <table className="doc-table">
          <thead><tr><th /><th className="num">Projects a month</th><th className="num">Average project</th><th className="num">Gross margin %</th><th className="num">Manufacturing $ a month</th></tr></thead>
          <tbody>{(['conservative', 'expected', 'optimistic'] as const).map((k) => {
            const c = s.cases[k];
            const set = (patch: Partial<typeof c>) => put({ cases: { ...s.cases, [k]: { ...c, ...patch } } });
            return <tr key={k}><td>{k[0].toUpperCase() + k.slice(1)}</td>{(['projectsPerMonth', 'avgProjectValue', 'grossMarginPct', 'productionRevenue'] as const).map((f) => <td key={f} className="num"><input inputMode="decimal" className="cell-in" defaultValue={c[f] || ''} onBlur={(e) => set({ [f]: num(e.target.value) })} /></td>)}</tr>;
          })}</tbody>
        </table>
      </Section>
      <Section title="What it comes to">
        <div className="dash-cards">
          <div className="qs-card"><span className="qs-label">Cash needed up front</span><span className="qs-num">{money(r.oneTimeCash)}</span><span className="muted">equipment paid in cash, down payment, working capital</span></div>
          <div className="qs-card"><span className="qs-label">Added a month, in the books</span><span className="qs-num">{money(r.addedExpenseFixed)}</span><span className="muted">incl. {money(r.depreciationMonthly)} depreciation, {money(r.interestYear1Monthly)} interest</span></div>
          <div className="qs-card"><span className="qs-label">Added a month, in cash</span><span className="qs-num">{money(r.addedCashFixed)}</span><span className="muted">incl. the {money(r.loanPayment)} loan payment ({money(r.principalYear1Monthly)} principal)</span></div>
          <div className="qs-card"><span className="qs-label">Extra revenue to cover it</span><span className="qs-num">{money(r.incrementalBreakEven)}</span><span className="muted">a month; {money(r.incrementalCashBreakEven)} in cash; {Number.isFinite(r.incrementalProjects) ? `${r.incrementalProjects.toFixed(1)} projects` : ''}</span></div>
        </div>
        <p className="hint">The whole business breaks even, the owner paid, at {money(r.totalBreakEven)} a month{Number.isFinite(r.projectsNeeded) ? `: about ${r.projectsNeeded.toFixed(1)} projects a month at the expected average` : ''}.</p>
        <table className="doc-table">
          <thead><tr><th /><th className="num">Revenue</th><th className="num">Operating profit</th><th className="num">Cash a month (yr 1)</th><th className="num">CNC hours</th><th className="num">Pays back</th></tr></thead>
          <tbody>{r.cases.map((c) => <tr key={c.name}><td>{c.name[0].toUpperCase() + c.name.slice(1)}</td><td className="num">{money(c.revenue)}{c.capacityLimited ? <span className="warn-text"> (capped)</span> : null}</td><td className={`num${c.operatingProfit < 0 ? ' warn-text' : ''}`}>{money(c.operatingProfit)}</td><td className={`num${c.cashFlow < 0 ? ' warn-text' : ''}`}>{money(c.cashFlow)}</td><td className="num">{Math.round(c.cncHours)}</td><td className="num">{c.paybackMonths == null ? 'not in 10 yrs' : `${c.paybackMonths} months`}</td></tr>)}</tbody>
        </table>
        <p className="hint">Operating profit is in the books (depreciation and interest in; loan principal out). Cash is what the bank sees (the loan payment in; depreciation out), after the owner’s W-2 pay. Payback counts the cash against carrying on as now.</p>
        {r.warnings.length > 0 && <ul className="qa-list">{r.warnings.map((w, i) => <li key={i} className="qa-block">{w}</li>)}</ul>}
      </Section>
    </>
  );
}

/* ---------- The owner's time and the CNC ---------- */

function TimePart() {
  const shop = useShop();
  const o = ownerOf(shop.owner);
  const [weeks, setWeeks] = useState(4);
  const now = Date.now();
  const b = useMemo(() => timeBreakdown(Object.values(shop.entries), Object.values(shop.runs), now - weeks * 7 * 864e5, now, o), [shop.entries, shop.runs, weeks, o]); // eslint-disable-line react-hooks/exhaustive-deps
  const month = useMemo(() => timeBreakdown(Object.values(shop.entries), Object.values(shop.runs), now - 28 * 864e5, now, o), [shop.entries, shop.runs, o]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = Object.values(shop.jobs).filter((j) => j.status === 'active');
  const planned = active.reduce((t, j) => t + Math.max(0, j.estHours - jobHours(j.id, shop).total), 0) + Object.values(shop.orders).filter((x) => ['ordered', 'cutting'].includes(x.status)).reduce((t, x) => t + priceOrder(x, o.attendedShare).ownerHours, 0);
  const left = ownerHoursLeft(o, 4, planned, month);
  const sheets = Object.values(shop.summaries).filter((s) => s.sales === 'signed' && s.exec !== 'complete' && s.exec !== 'install' && s.exec !== 'punch list').reduce((t, s) => t + (s.sheets ?? 0), 0) + Object.values(shop.orders).filter((x) => ['ordered', 'cutting'].includes(x.status)).reduce((t, x) => t + priceOrder(x).sheets, 0);
  const cnc = cncProjection(sheets, 4, o);
  const bench = benchmarks(Object.values(shop.jobs), Object.values(shop.entries), Object.values(shop.runs), o.cncSince);
  const runs = Object.values(shop.runs).sort((a, b2) => b2.start - a.start).slice(0, 12);
  const [run, setRun] = useState({ date: today(), hours: '', attended: false, jobId: '', note: '' });
  const order: OwnerActivity[] = ['consult', 'design', 'purchasing', 'cncSetup', 'attended', 'assembly', 'finishPrep', 'finishing', 'install', 'admin', 'rework', 'other'];
  const tracking = useMemo(() => {
    const days = [];
    const proj = new Set(activitiesNow().filter((a) => a.project).map((a) => a.id));
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    for (let k = 1; k <= 28; k++) { const day = d0.getTime() - k * 864e5; days.push(checkDay({ entries: Object.values(shop.entries), timer: null, appointments: [], presence: (shop.clock.presence ?? []).map((p) => ({ kind: p.kind, place: p.place, at: p.at })), runs: Object.values(shop.runs), dayStart: day, dayEnd: day + 864e5, now: Date.now(), projectActivities: proj, shopJob: SHOP_JOB })); }
    return trackingCompleteness(days);
  }, [shop.entries, shop.runs, shop.clock.presence]);
  const periods = periodReport(Object.values(shop.jobs), Object.values(shop.entries), Object.values(shop.runs), o.periods ?? {});
  return (
    <>
      <DayCheck />
      <Section title="Tracking, the last four weeks">
        <p>{tracking.days} days with time on the clock; <b>{Math.round(tracking.completeness * 100)}%</b> of the working days accounted for ({tracking.tracked.toFixed(1)} h on the clock, {tracking.gaps.toFixed(1)} h missing between); {Math.round(tracking.confirmedShare * 100)}% of it confirmed. {tracking.openIssues} thing{tracking.openIssues === 1 ? '' : 's'} still to look at.</p>
      </Section>
      <div className="dash-cards">
        <div className="qs-card"><span className="qs-label">Production hours left (4 weeks)</span><span className={`qs-num${left.left < 0 ? ' warn-text' : ''}`}>{Math.round(left.left)} h</span><span className="muted">{Math.round(left.available)} available ({left.perWeek} a week, from the {left.from === 'clock' ? 'clock' : 'settings'}) less {Math.round(left.planned)} sold</span></div>
        <div className="qs-card"><span className="qs-label">CNC load (4 weeks)</span><span className="qs-num">{pct(cnc.utilization)}</span><span className="muted">{sheets} sheets ≈ {Math.round(cnc.hours)} h of {cnc.capacity}; {Math.round(cnc.attendedHours)} h attended</span></div>
        <div className="qs-card"><span className="qs-label">Production share</span><span className="qs-num">{pct(b.productionShare)}</span><span className="muted">of {Math.round(b.total)} h on the clock</span></div>
        <div className="qs-card"><span className="qs-label">CNC ran</span><span className="qs-num">{Math.round(b.machine.hours)} h</span><span className="muted">{Math.round(b.machine.unattended)} unattended, {Math.round(b.machine.concurrent)} while you worked</span></div>
      </div>
      <Section title="Where the hours went" aside={<select value={weeks} onChange={(e) => setWeeks(+e.target.value)}><option value={1}>Last week</option><option value={4}>Last 4 weeks</option><option value={13}>Last 13 weeks</option><option value={52}>Last year</option></select>}>
        <table className="doc-table">
          <thead><tr><th /><th className="num">Hours</th><th className="num">Share</th><th>Counts as</th></tr></thead>
          <tbody>{order.filter((a) => b.byActivity[a] > 0.05).map((a) => <tr key={a}><td>{activityLabel[a]}</td><td className="num">{b.byActivity[a].toFixed(1)}</td><td className="num">{pct(b.total ? b.byActivity[a] / b.total : 0)}</td><td className="muted">{activityKind[a]}</td></tr>)}</tbody>
        </table>
        <p className="hint">{b.perWeek.toFixed(1)} hours a week on the clock against {o.hoursPerWeek} worked. Time on the clock is by task: Consult &amp; estimate, CNC setup, CNC run (attended), Finish prep, Admin and Rework are on the Job &amp; clock tab. Selling and admin can go on a “Shop &amp; office” job.</p>
      </Section>
      <Section title="CNC run time">
        <p className="hint">The machine’s own hours, apart from yours: an unattended run while you assemble counts for both.</p>
        <div className="grid3">
          <label>Date <input type="date" value={run.date} onChange={(e) => setRun({ ...run, date: e.target.value })} /></label>
          <label>Hours <input inputMode="decimal" value={run.hours} onChange={(e) => setRun({ ...run, hours: e.target.value })} /></label>
          <label>Job <select value={run.jobId} onChange={(e) => setRun({ ...run, jobId: e.target.value })}><option value="">—</option>{Object.values(shop.jobs).filter((j) => j.status === 'active').map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select></label>
          <label><input type="checkbox" checked={run.attended} onChange={(e) => setRun({ ...run, attended: e.target.checked })} /> I stood at it</label>
          <label>Note <input value={run.note} onChange={(e) => setRun({ ...run, note: e.target.value })} /></label>
          <button className="mini" disabled={!(num(run.hours) > 0)} onClick={() => { const start = new Date(`${run.date}T08:00`).getTime(); void saveRun({ id: uid('run'), start, end: start + num(run.hours) * 36e5, attended: run.attended, ...(run.jobId ? { jobId: run.jobId, jobKey: shop.jobs[run.jobId]?.jobKey } : {}), ...(run.note ? { note: run.note } : {}) }); setRun({ ...run, hours: '', note: '' }); }}>Add run</button>
        </div>
        {runs.length > 0 && <ul className="dash-list">{runs.map((r) => <li key={r.id}>{new Date(r.start).toLocaleDateString('en-US')}: {((r.end - r.start) / 36e5).toFixed(1)} h {r.attended ? 'attended' : 'unattended'}{r.jobId ? ` · ${shop.jobs[r.jobId]?.name ?? ''}` : ''}{r.note ? ` · ${r.note}` : ''} <button className="mini" onClick={() => void deleteRun(r.id)}>×</button></li>)}</ul>}
      </Section>
      <Section title="Across operating periods">
        <div className="grid3">
          <label>Cabinet Studio from <input type="date" defaultValue={o.periods?.studio ?? ''} onBlur={(e) => void saveOwner({ ...shop.owner, periods: { ...o.periods, studio: e.target.value || undefined } })} /></label>
          <label>New shop and CNC from <input type="date" defaultValue={o.periods?.shop ?? ''} onBlur={(e) => void saveOwner({ ...shop.owner, periods: { ...o.periods, shop: e.target.value || undefined } })} /></label>
          <label>Established CNC production from <input type="date" defaultValue={o.periods?.cncEstablished ?? ''} onBlur={(e) => void saveOwner({ ...shop.owner, periods: { ...o.periods, cncEstablished: e.target.value || undefined } })} /></label>
        </div>
        {periods.length ? (
          <table className="doc-table">
            <thead><tr><th /><th className="num">Your hours</th><th className="num">Production</th><th className="num">Not billable</th><th className="num">Rework</th><th className="num">Material handling</th><th className="num">CNC h</th><th className="num">Jobs done</th><th className="num">Revenue / your hour</th><th className="num">Gross profit / your hour</th><th className="num">Actual ÷ estimate</th></tr></thead>
            <tbody>{periods.map((r) => <tr key={r.period}><td>{PERIOD_LABELS[r.period]}</td><td className="num">{Math.round(r.ownerHours)}</td><td className="num">{pct(r.ownerHours ? r.production / r.ownerHours : 0)}</td><td className="num">{pct(r.ownerHours ? r.nonbillable / r.ownerHours : 0)}</td><td className="num">{r.rework.toFixed(1)}</td><td className="num">{r.materialHandling.toFixed(1)}</td><td className="num">{Math.round(r.machineHours)}</td><td className="num">{r.jobs}</td><td className="num">{money(r.revenuePerHour)}</td><td className="num">{money(r.profitPerHour)}</td><td className="num">{r.estimateRatio ? `${Math.round(r.estimateRatio * 100)}%` : '—'}</td></tr>)}</tbody>
          </table>
        ) : <p className="hint">Set the dates above; each period’s hours and finished jobs show here.</p>}
        <p className="hint">Revenue and gross profit (price less materials) of jobs finished in the period, over every hour you worked in it (selling, buying and the books included). When jobs take fewer hours, prices stay as they are unless you change them: lower hours show up as more profit an hour.</p>
      </Section>
      <Section title="Before and after the CNC">
        {!o.cncSince ? <p className="hint">Set the date the CNC went into use (on the left) to compare finished jobs before and after.</p> : (
          <table className="doc-table">
            <thead><tr><th /><th className="num">Jobs</th><th className="num">Revenue an owner hour</th><th className="num">Hours per $1,000</th><th className="num">Rework hours</th><th className="num">CNC hours</th></tr></thead>
            <tbody>{(['before', 'after'] as const).map((k) => { const x = bench[k]; return <tr key={k}><td>{k === 'before' ? 'Before' : 'With the CNC'}</td><td className="num">{x.jobs}</td><td className="num">{money(x.revenuePerHour)}</td><td className="num">{x.hoursPerThousand.toFixed(1)}</td><td className="num">{x.reworkHours.toFixed(1)}</td><td className="num">{x.machineHours.toFixed(1)}</td></tr>; })}</tbody>
          </table>
        )}
      </Section>
    </>
  );
}

/* ---------- Sales pipeline ---------- */

export function useLeadRows(): LeadRow[] {
  const shop = useShop();
  return useMemo(() => {
    const costs = { ...defaultCosts(), ...shop.costs };
    const rows: LeadRow[] = Object.values(shop.summaries).filter((s) => s.lead).map((s) => {
      const j = s.shopJobId ? shop.jobs[s.shopJobId] : Object.values(shop.jobs).find((x) => x.jobKey === s.jobKey);
      const h = j ? jobHours(j.id, shop).total : 0;
      const profit = j?.status === 'done' && j.costingDone ? (s.soldTotal ?? j.quote) - j.materials - h * (costs.directLaborRate + overheadRate(costs)) : undefined;
      return { key: s.jobKey, name: s.client || s.name, ...s.lead!, ...(profit != null ? { profit } : {}), inBacklog: s.sales === 'signed' && s.exec !== 'complete', hoursLeft: j ? Math.max(0, j.estHours - h) : s.estHours };
    });
    for (const o of Object.values(shop.orders)) rows.push({ ...orderLead(o), hoursLeft: ['ordered', 'cutting', 'ready'].includes(o.status) ? priceOrder(o).ownerHours : 0 });
    return rows;
  }, [shop.summaries, shop.jobs, shop.entries, shop.orders, shop.costs]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function pipelineTarget(s = useShop.getState()) {
  const o = ownerOf(s.owner);
  if (o.targetRevenuePerMonth) return { value: o.targetRevenuePerMonth, from: 'set by hand' };
  if (s.baseline?.months.length) { const r = baselineReport(s.baseline.months); if (Number.isFinite(r.breakEvenWithOwner)) return { value: r.breakEvenWithOwner, from: 'break-even with the owner paid' }; }
  return null;
}

function PipelinePart() {
  const rows = useLeadRows();
  const shop = useShop();
  const [months, setMonths] = useState(12);
  const target = pipelineTarget(shop);
  const recent = timeBreakdown(Object.values(shop.entries), Object.values(shop.runs), Date.now() - 28 * 864e5, Date.now(), ownerOf(shop.owner));
  const r = pipelineReport(rows, today(), { months, target: target?.value, productionHoursPerWeek: ownerHoursLeft(ownerOf(shop.owner), 1, 0, recent).perWeek });
  return (
    <>
      <div className="dash-cards">
        <div className="qs-card"><span className="qs-label">Inquiry → quote</span><span className="qs-num">{pct(r.inquiryToQuote)}</span><span className="muted">{r.quoted} of {r.inquiries}</span></div>
        <div className="qs-card"><span className="qs-label">Quote → sale</span><span className="qs-num">{pct(r.quoteToSale)}</span><span className="muted">{r.sold} sold, {r.lost} lost</span></div>
        <div className="qs-card"><span className="qs-label">Average job · cycle</span><span className="qs-num">{money(r.avgValue)}</span><span className="muted">{r.avgCycleDays != null ? `${Math.round(r.avgCycleDays)} days inquiry to sale` : 'no cycle yet'}</span></div>
        <div className="qs-card"><span className="qs-label">Sold backlog</span><span className="qs-num">{money(r.backlog.value)}</span><span className="muted">{Math.round(r.backlog.hours)} h{r.backlog.weeks != null ? `, ${r.backlog.weeks.toFixed(1)} weeks` : ''}; {money(r.openQuotes.weighted)} more likely from quotes out</span></div>
      </div>
      <p className="hint">Over the last <select value={months} onChange={(e) => setMonths(+e.target.value)}><option value={6}>6</option><option value={12}>12</option><option value={24}>24</option></select> months. {target ? `Needed: ${money(target.value)} a month (${target.from}); sold: ${money(r.soldPerMonth)} a month.` : 'Set the revenue needed a month (left), or import the financial baseline, to check sales against it.'}{r.needed ? ` That takes about ${r.needed.inquiries.toFixed(1)} inquiries, ${r.needed.quotes.toFixed(1)} quotes and ${r.needed.sales.toFixed(1)} sales a month; inquiries have been ${r.inquiriesPerMonth.toFixed(1)} a month.` : ''}</p>
      {r.warnings.length > 0 && <ul className="qa-list">{r.warnings.map((w, i) => <li key={i} className="qa-block">{w}</li>)}</ul>}
      <PresentationEffect rows={rows} />
      <Section title="By lead source">
        <table className="doc-table">
          <thead><tr><th>Source</th><th className="num">Inquiries</th><th className="num">Quoted</th><th className="num">Sold</th><th className="num">Close rate</th><th className="num">Revenue</th><th className="num">{overheadSet({ ...defaultCosts(), ...shop.costs }) ? 'Profit after overhead' : 'Gross profit (no overhead set)'}</th></tr></thead>
          <tbody>{r.bySource.map((s) => <tr key={s.source}><td>{s.source}</td><td className="num">{s.inquiries}</td><td className="num">{s.quoted}</td><td className="num">{s.sold}</td><td className="num">{pct(s.closeRate)}</td><td className="num">{money(s.revenue)}</td><td className="num">{s.profitKnown ? `${money(s.profit)}${s.profitKnown < s.sold ? ` (${s.profitKnown} of ${s.sold})` : ''}` : '—'}</td></tr>)}</tbody>
        </table>
        <p className="hint">Profit counts finished jobs with every cost recorded: the price less materials and the clock’s hours at the labor cost and overhead.</p>
      </Section>
      {r.lostReasons.length > 0 && <Section title="Why jobs were lost"><ul className="dash-list">{r.lostReasons.map((x) => <li key={x.reason}>{x.reason}: {x.count}</li>)}</ul></Section>}
      {r.followUps.length > 0 && <Section title="Follow-ups"><ul className="dash-list">{r.followUps.map((f) => <li key={f.key} className={f.overdue ? 'warn-text' : ''}>{f.on}: {f.name}</li>)}</ul></Section>}
      <Section title="Website and advertising">
        <p className="hint">Search Console, Analytics, Squarespace, Google Business Profile and ad accounts aren’t connected yet: each needs its own sign-in through the portal (Google’s are read-only and free to use). Until then, record each inquiry’s source on its client page, and the revenue by source above shows what each brings in.</p>
      </Section>
    </>
  );
}

/* ---------- Manufacturing-only orders ---------- */

function OrdersPart() {
  const orders = useShop((s) => s.orders);
  const owner = ownerOf(useShop((s) => s.owner));
  const costs = { ...defaultCosts(), ...useShop((s) => s.costs) };
  const list = Object.values(orders).sort((a, b) => b.createdAt - a.createdAt);
  const [openId, setOpenId] = useState<string | null>(null);
  const o = openId ? orders[openId] : undefined;
  return (
    <>
      <p className="hint">Work with no room design, client page or install: contract CNC cutting, boxes and components, HDF doors, panels, furniture parts and repeat products for contractors and other shops. Priced from material, machine time and your time; it counts in the pipeline and the CNC’s load.</p>
      <div className="order-actions"><button className="primary" onClick={() => { const n = newOrder({ machineRate: 120, laborRate: useShop.getState().rate || 75 }); void saveOrder(n); setOpenId(n.id); }}>New order</button></div>
      <table className="doc-table">
        <thead><tr><th>Customer</th><th>What</th><th>Status</th><th className="num">Price</th><th className="num">Your hours</th><th>Due</th></tr></thead>
        <tbody>{list.map((x) => { const p = priceOrder(x, owner.attendedShare, costs.directLaborRate); return <tr key={x.id} className={x.id === openId ? 'on' : ''} onClick={() => setOpenId(x.id)} style={{ cursor: 'pointer' }}><td>{x.customer || 'New order'}</td><td>{orderKindLabel[x.kind]}</td><td>{orderStatusLabel[x.status]}</td><td className="num">{money(p.price)}</td><td className="num">{p.ownerHours.toFixed(1)}</td><td>{x.due ?? ''}</td></tr>; })}</tbody>
      </table>
      {o && <OrderEdit o={o} attendedShare={owner.attendedShare} directLaborRate={costs.directLaborRate} onClose={() => setOpenId(null)} />}
    </>
  );
}

function OrderEdit({ o, attendedShare, directLaborRate, onClose }: { o: ProductionOrder; attendedShare: number; directLaborRate: number; onClose: () => void }) {
  const put = (patch: Partial<ProductionOrder>) => void saveOrder({ ...o, ...patch });
  const p = priceOrder(o, attendedShare, directLaborRate);
  const setItem = (i: number, patch: Partial<ProductionOrder['items'][number]>) => put({ items: o.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <Section title={o.customer || 'Order'} aside={<button className="mini" onClick={onClose}>Close</button>}>
      <div className="grid3">
        <label>Customer <input defaultValue={o.customer} key={o.id + 'c'} onBlur={(e) => put({ customer: e.target.value })} /></label>
        <label>Customer is <select value={o.customerType} onChange={(e) => put({ customerType: e.target.value as ProductionOrder['customerType'] })}>{['contractor', 'cabinet shop', 'designer', 'homeowner', 'other'].map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>Work <select value={o.kind} onChange={(e) => put({ kind: e.target.value as OrderKind })}>{(Object.keys(orderKindLabel) as OrderKind[]).map((k) => <option key={k} value={k}>{orderKindLabel[k]}</option>)}</select></label>
        <label>Lead source <input defaultValue={o.source ?? ''} key={o.id + 's'} onBlur={(e) => put({ source: e.target.value })} /></label>
        <label>Due <input type="date" value={o.due ?? ''} onChange={(e) => put({ due: e.target.value || undefined })} /></label>
        <label>Status <select value={o.status} onChange={(e) => put({ status: e.target.value as ProductionOrder['status'] })}>{(Object.keys(orderStatusLabel) as ProductionOrder['status'][]).map((k) => <option key={k} value={k}>{orderStatusLabel[k]}</option>)}</select></label>
      </div>
      <table className="doc-table">
        <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Material $ ea.</th><th className="num">Sheets ea.</th><th className="num">CNC min ea.</th><th className="num">Hands-on min ea.</th><th className="num">Each</th><th className="num">Total</th><th /></tr></thead>
        <tbody>{o.items.map((it, i) => (
          <tr key={it.id}>
            <td><input defaultValue={it.desc} onBlur={(e) => setItem(i, { desc: e.target.value })} /></td>
            {(['qty', 'materialCost', 'sheets', 'cncMinutes', 'laborMinutes'] as const).map((f) => <td key={f} className="num"><input inputMode="decimal" className="cell-in" defaultValue={it[f] || ''} onBlur={(e) => setItem(i, { [f]: num(e.target.value) })} /></td>)}
            <td className="num">{money(p.lines[i]?.unit ?? 0)}</td><td className="num">{money(p.lines[i]?.total ?? 0)}</td>
            <td><button className="mini" onClick={() => put({ items: o.items.filter((_, j) => j !== i) })}>×</button></td>
          </tr>
        ))}</tbody>
      </table>
      <button className="mini" onClick={() => put({ items: [...o.items, newItem()] })}>Add an item</button>
      <div className="grid3">
        <NumIn label="Setup and programming, min" value={o.setupMinutes} onSave={(v) => put({ setupMinutes: v })} />
        <NumIn label="CNC $ an hour" value={o.machineRate} onSave={(v) => put({ machineRate: v })} />
        <NumIn label="Your $ an hour" value={o.laborRate} onSave={(v) => put({ laborRate: v })} />
        <NumIn label="Material markup, %" value={o.materialMarkupPct} onSave={(v) => put({ materialMarkupPct: v })} />
        <NumIn label="Agreed price (blank: worked out)" value={o.price ?? 0} onSave={(v) => put({ price: v || undefined })} />
      </div>
      <p>Price <b>{money(p.price)}</b>{o.price != null ? <span className="muted"> (worked out: {money(p.worked)})</span> : null} · {p.sheets} sheets · CNC {p.cncHours} h · your time {p.ownerHours} h · {money(p.perOwnerHour)} an hour of yours after material · {money(p.contribution)} left for the machine and overhead</p>
      <div className="order-actions">
        {o.status !== 'paid' && o.status !== 'lost' && <button className="primary" onClick={() => void saveOrder(advance(o))}>Mark {orderStatusLabel[advance(o).status].toLowerCase()}</button>}
        {o.status === 'quote' && <button className="mini" onClick={() => { const why = prompt('Why was it lost?', 'Price'); if (why != null) put({ status: 'lost', lostReason: why }); }}>Lost</button>}
        <button className="mini" onClick={() => void saveOrder(repeatOrder(o))}>Repeat order</button>
        <button className="mini" onClick={() => { if (confirm('Delete this order?')) { void deleteOrder(o.id); onClose(); } }}>Delete</button>
      </div>
      <p className="hint">Invoicing stays in QuickBooks (or the Money tab for portal jobs): marking it invoiced or paid here only records it.</p>
    </Section>
  );
}

/* ---------- A client's sales record, on the Clients page ---------- */

export function LeadSection({ lead, onChange }: { lead: Lead | undefined; onChange: (l: Lead) => void }) {
  const l = lead ?? {};
  const set = (patch: Partial<Lead>) => onChange({ ...l, ...patch });
  const date = (k: 'inquiryOn' | 'consultationOn' | 'quoteOn' | 'followUp' | 'outcomeOn', label: string) => <label>{label} <input type="date" value={l[k] ?? ''} onChange={(e) => set({ [k]: e.target.value || undefined })} /></label>;
  return (
    <section className="sheet-sec">
      <h3>Sales</h3>
      <div className="grid3">
        {date('inquiryOn', 'Inquiry')}
        <label>Project type <select value={l.projectType ?? ''} onChange={(e) => set({ projectType: e.target.value || undefined })}><option value="">—</option>{PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Rough value <input inputMode="decimal" defaultValue={l.estValue ?? ''} onBlur={(e) => set({ estValue: num(e.target.value) || undefined })} /></label>
        <label>Qualified <select value={l.qualification ?? 'new'} onChange={(e) => set({ qualification: e.target.value as Lead['qualification'] })}><option value="new">Not yet</option><option value="qualified">Qualified</option><option value="not a fit">Not a fit</option></select></label>
        <label>Consultation <select value={l.consultation ?? 'none'} onChange={(e) => set({ consultation: e.target.value as Lead['consultation'] })}><option value="none">None</option><option value="scheduled">Scheduled</option><option value="done">Done</option></select></label>
        {date('followUp', 'Follow up on')}
        {date('quoteOn', 'Quoted on')}
        <label>Quote value <input inputMode="decimal" defaultValue={l.quoteValue ?? ''} onBlur={(e) => set({ quoteValue: num(e.target.value) || undefined })} /></label>
        <label>Outcome <select value={l.outcome ?? ''} onChange={(e) => set({ outcome: (e.target.value || undefined) as Lead['outcome'] })}><option value="">From the job</option><option value="open">Open</option><option value="sold">Sold</option><option value="lost">Lost</option></select></label>
        {l.outcome === 'lost' && <label>Why lost <select value={l.lostReason ?? ''} onChange={(e) => set({ lostReason: e.target.value || undefined })}><option value="">—</option>{LOST_REASONS.map((t) => <option key={t}>{t}</option>)}</select></label>}
        {(l.outcome === 'lost' || l.outcome === 'sold') && date('outcomeOn', l.outcome === 'sold' ? 'Sold on' : 'Lost on')}
      </div>
      <p className="hint">Blank dates and values come from the job: the first meeting, the first proposal published, the signature. The pipeline on the Business tab adds these up by lead source.</p>
    </section>
  );
}

/** Does presenting help? Close rate and average contract, presented against not, several designs against one. */
function PresentationEffect({ rows }: { rows: LeadRow[] }) {
  const e = presentationEffect(rows);
  return (
    <Section title="Presentations and sales">
      <table className="doc-table">
        <thead><tr><th /><th className="num">Decided quotes</th><th className="num">Sold</th><th className="num">Close rate</th><th className="num">Average contract</th></tr></thead>
        <tbody>{e.rows.map((r) => <tr key={r.group}><td>{r.group}</td><td className="num">{r.quoted}</td><td className="num">{r.sold}</td><td className="num">{pct(r.closeRate)}</td><td className="num">{money(r.avgValue)}</td></tr>)}</tbody>
      </table>
      <p className="hint">{e.note} A presentation is noted when you present it in person, download the package, or publish the proposal to the portal.</p>
    </Section>
  );
}
