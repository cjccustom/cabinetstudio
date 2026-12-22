// The job's business on its Clients page: where it stands (sales and production, apart from its stage
// folder), what happened (its history), the client's decisions, what it costs (estimate, committed,
// actual, profit) and its purchases from requirement to delivery. Purchases and costs are kept in the
// shop's shared data under the job's key; nothing is ordered or posted to QuickBooks from here.
import { sameSupplier } from '../model/solidStockUse';
import { useEffect, useMemo, useState } from 'react';
import { reconcile } from '../model/costReconciliation';
import { useStore } from '../store';
import { execLabel, execStatusOf, logActivity, salesLabel, salesStatusOf, type ExecStatus, type SalesStatus } from '../model/dashboard';
import { choose, decisionState, newDecision, type Decision } from '../model/decisions';
import { designFingerprint } from '../model/revisions';
import { jobLedger, ledgerExport, newExpense, defaultCosts, overheadNeedsConfirming, type Expense, type GapKind } from '../model/ledger';
import { categoryInfo, type CostCategory } from '../model/costReconciliation';
import { backorders, jobKeyOf, purchaseCost, purchaseStatusLabel, receive, requirements, type Purchase, type PurchaseStatus } from '../model/procurement';
import { contractTotal, received as contractReceived } from '../model/contract';
import { deleteExpense, downloadText, saveExpense, saveJob, savePurchase, startShop, useShop } from '../shop/shop';

const money = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
const today = () => new Date().toISOString().slice(0, 10);

export function JobBusiness() {
  const project = useStore((s) => s.project);
  useEffect(() => { void startShop(); }, []);
  if (!project.dropbox) return null;
  return (
    <>
      <StatusAndHistory />
      <DecisionsSection />
      <CostsSection />
      <ReconciliationSection />
      <PurchasesSection />
    </>
  );
}

function StatusAndHistory() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const [note, setNote] = useState('');
  const stage = project.dropbox?.stage;
  const sales = salesStatusOf(project, stage), exec = execStatusOf(project, stage);
  const set = (patch: { salesStatus?: SalesStatus; execStatus?: ExecStatus }, text: string) => commit((p) => logActivity({ ...p, ...patch }, 'status', text));
  const list = [...(project.activity ?? [])].reverse();
  return (
    <section className="sheet-sec">
      <h3>Where it stands</h3>
      <div className="grid2">
        <label>Sales <select value={project.salesStatus ?? ''} onChange={(e) => set({ salesStatus: (e.target.value || undefined) as SalesStatus | undefined }, `Sales: ${e.target.value ? salesLabel[e.target.value as SalesStatus] : `back to following the job (${salesLabel[sales]})`}`)}>
          <option value="">Follow the job ({salesLabel[salesStatusOf({ ...project, salesStatus: undefined }, stage)]})</option>
          {(Object.keys(salesLabel) as SalesStatus[]).map((k) => <option key={k} value={k}>{salesLabel[k]}</option>)}
        </select></label>
        <label>Production <select value={project.execStatus ?? ''} onChange={(e) => set({ execStatus: (e.target.value || undefined) as ExecStatus | undefined }, `Production: ${e.target.value ? execLabel[e.target.value as ExecStatus] : 'back to following the job'}`)}>
          <option value="">Follow the job ({execLabel[execStatusOf({ ...project, execStatus: undefined }, stage)]})</option>
          {(Object.keys(execLabel) as ExecStatus[]).map((k) => <option key={k} value={k}>{execLabel[k]}</option>)}
        </select></label>
      </div>
      <p className="hint">Now: {salesLabel[sales]} · {execLabel[exec]}. The stage folder in Dropbox stays as it is; these say where the sale and the work stand.</p>
      <h4>History</h4>
      {list.length ? <ul className="activity">{list.slice(0, 30).map((a, i) => <li key={i}><span className="muted">{new Date(a.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span> {a.text}</li>)}</ul> : <p className="hint">Nothing yet: proposals, signatures, approvals, payments, revisions, orders and releases appear here as they happen.</p>}
      <div className="order-actions"><input aria-label="Add a note to the history" placeholder="Add a note (a call, a site visit…)" value={note} onChange={(e) => setNote(e.target.value)} /><button className="mini" disabled={!note.trim()} onClick={() => { commit((p) => logActivity(p, 'note', note.trim())); setNote(''); }}>Add</button></div>
    </section>
  );
}

function DecisionsSection() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const list = project.decisions ?? [];
  const signed = !!(project.portal?.status?.signed && !project.portal.status.cancelled) || !!project.contract;
  const put = (d: Decision) => commit((p) => ({ ...p, decisions: (p.decisions ?? []).map((x) => (x.id === d.id ? d : x)) }));
  const add = () => { const t = window.prompt('The decision (e.g. Door style, Paint color, Pulls):'); if (t?.trim()) commit((p) => ({ ...p, decisions: [...(p.decisions ?? []), newDecision(t.trim(), ['Option 1', 'Option 2'])] })); };
  return (
    <section className="sheet-sec">
      <h3>Client decisions</h3>
      <p className="hint">What the client has to choose, with what each option does to the price and when it’s needed. On the client’s page they see these with their deadlines. On a signed job a choice that changes the price waits for its change order.</p>
      {list.map((d) => {
        const st = decisionState(d, today());
        return (
          <details key={d.id} className="decision" open={st !== 'made'}>
            <summary><b>{d.title}</b> <span className={st === 'overdue' ? 'warn-text' : 'muted'}>{st}{d.deadline ? `, by ${d.deadline}` : ''}</span></summary>
            <div className="grid3">
              <label>Deadline <input type="date" value={d.deadline ?? ''} onChange={(e) => put({ ...d, deadline: e.target.value || undefined })} /></label>
              <label><input type="checkbox" checked={d.required} onChange={(e) => put({ ...d, required: e.target.checked })} /> Required</label>
              <label><input type="checkbox" checked={(d.affects ?? []).includes('purchasing')} onChange={(e) => put({ ...d, affects: e.target.checked ? [...(d.affects ?? []), 'purchasing'] : (d.affects ?? []).filter((x) => x !== 'purchasing') })} /> Holds up ordering</label>
            </div>
            <table className="doc-table"><tbody>
              {d.options.map((o) => (
                <tr key={o.id}>
                  <td><input aria-label="Option" value={o.label} onChange={(e) => put({ ...d, options: d.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })} /></td>
                  <td><input aria-label="Price change" inputMode="decimal" style={{ width: 90 }} value={o.priceDelta || ''} placeholder="$0" onChange={(e) => put({ ...d, options: d.options.map((x) => (x.id === o.id ? { ...x, priceDelta: parseFloat(e.target.value) || 0 } : x)) })} /></td>
                  <td>{d.chosen?.optionId === o.id ? <b>Chosen{d.chosen.from === 'client' ? ` by ${d.chosen.by}` : ''}</b> : <button className="mini" onClick={() => {
                    const r = choose(d, o.id, 'the shop', designFingerprint(project), signed, 'shop', project.alts?.length ? project.altName : undefined);
                    commit((p) => logActivity({ ...p, decisions: (p.decisions ?? []).map((x) => (x.id === d.id ? r.decision : x)) }, 'decision', `${d.title}: ${o.label}${r.changeOrder ? ` (waits on a change order for ${money(r.changeOrder.amount)})` : ''}`));
                  }}>Choose</button>}</td>
                </tr>
              ))}
            </tbody></table>
            {st === 'awaiting change order' && <p className="warn">This changes a signed job’s price: publish a change order for it (Portal, Change orders), then tick when it’s approved. <label><input type="checkbox" checked={!!d.changeOrder?.approved} onChange={(e) => put({ ...d, changeOrder: { ...d.changeOrder, approved: e.target.checked } })} /> Change order approved</label></p>}
            <div className="order-actions"><button className="mini" onClick={() => put({ ...d, options: [...d.options, { id: `${d.id}-${d.options.length + 1}`, label: 'Another option', priceDelta: 0 }] })}>+ Option</button><button className="mini" onClick={() => commit((p) => ({ ...p, decisions: (p.decisions ?? []).filter((x) => x.id !== d.id) }))}>Remove</button></div>
          </details>
        );
      })}
      <button className="mini" onClick={add}>+ Decision</button>
    </section>
  );
}

function CostsSection() {
  const project = useStore((s) => s.project);
  const shop = useShop();
  const key = jobKeyOf(project);
  const purchases = useMemo(() => Object.values(shop.purchases).filter((x) => x.jobKey === key), [shop.purchases, key]);
  const expenses = useMemo(() => Object.values(shop.expenses).filter((x) => x.jobKey === key), [shop.expenses, key]);
  const job = project.shopJobId ? shop.jobs[project.shopJobId] : undefined;
  const hours = useMemo(() => Object.values(shop.entries).filter((e) => e.jobId === project.shopJobId).reduce((t, e) => t + (e.end - e.start) / 3600e3, 0), [shop.entries, project.shopJobId]);
  // Labor not yet final (CS-623): clock entries that aren't confirmed, and a clock still running on the job
  const pendingHours = useMemo(() => Object.values(shop.entries).filter((e) => e.jobId === project.shopJobId && (e.status === 'provisional' || e.status === 'estimated' || !!e.review)).reduce((t, e) => t + (e.end - e.start) / 3600e3, 0), [shop.entries, project.shopJobId]);
  const timerRunning = !!project.shopJobId && shop.timer?.jobId === project.shopJobId;
  const st = project.portal?.status;
  const revenue = st?.signed && !st.cancelled
    ? { contract: st.signed.total ?? 0, changes: (st.change_orders ?? []).filter((c) => c.approved && !c.voided).reduce((t, c) => t + c.amount, 0), received: (st.invoices ?? []).reduce((t, i) => t + i.amount - i.balance, 0), source: 'portal' as const }
    : project.contract ? { contract: contractTotal(project.contract), changes: 0, received: contractReceived(project.contract), source: 'contract' as const } : { contract: 0, changes: 0, received: 0, source: 'none' as const };
  const L = useMemo(() => jobLedger({ p: project, purchases, expenses, hours, revenue, costs: { ...defaultCosts(project), ...shop.costs }, done: job?.status === 'done', costingDone: job?.costingDone, pendingHours, timerRunning, acknowledged: job?.costAck }), [project, purchases, expenses, hours, revenue.contract, revenue.changes, revenue.received, shop.costs, job, pendingHours, timerRunning]);
  const [draft, setDraft] = useState<Expense | null>(null);
  const row = (label: string, est: number | null, com: number | null, act: number | null) => <tr><td>{label}</td><td className="num">{est == null ? '' : money(est)}</td><td className="num">{com == null ? '' : money(com)}</td><td className="num">{act == null ? '' : money(act)}</td></tr>;
  return (
    <section className="sheet-sec">
      <h3>Costs and profit</h3>
      {!L.estimateComplete && <p className="warn"><b>Incomplete estimate:</b> {L.unpriced.length} item{L.unpriced.length > 1 ? 's have' : ' has'} no price ({L.unpriced.join('; ')}). The estimated cost below is the known subtotal; the estimated and projected profit are at most what’s shown.</p>}
      <table className="doc-table money-table">
        <caption className="hint" style={{ captionSide: 'top', textAlign: 'left' }}>Compared with: <b>{L.baseline.label}</b>.{L.drift && (Math.abs(L.drift.price) >= 0.5 || Math.abs(L.drift.hours) >= 0.05) ? ` The design has changed since: now ${L.drift.price >= 0 ? '+' : '−'}${money(Math.abs(L.drift.price))} in price and ${L.drift.hours >= 0 ? '+' : '−'}${Math.abs(Math.round(L.drift.hours * 10) / 10)} h; the comparison stays on the estimate as sold.` : ''}</caption>
        <thead><tr><th /><th className="num">Estimate{project.estimate ? ' (as sold)' : ' (current design)'}</th><th className="num">Committed</th><th className="num">Actual</th></tr></thead>
        <tbody>
          {row('Materials and extras', L.est.materials + L.est.extras, L.committed.materials, L.actual.materials)}
          {row('Finisher and electrician', L.est.subs, L.committed.subs, L.actual.subs)}
          {row(`Labor (${Math.round((project.estimate ?? L.estimate).hours)} h est., ${Math.round(L.actual.hours)} h on the clock)`, L.est.labor, null, L.actual.labor)}
          {row('Overhead', L.est.overhead, null, L.actual.overhead)}
          {L.actual.other ? row('Other', null, null, L.actual.other) : null}
          <tr className="strong"><td>Revenue (contract {money(L.revenue.contract)}{L.revenue.changes ? `, changes ${money(L.revenue.changes)}` : ''})</td><td className="num" colSpan={3}>{money(L.revenue.adjusted)} · received {money(L.revenue.received)}</td></tr>
          <tr className="strong"><td>Gross profit, before overhead{L.estimateComplete ? '' : ' (incomplete)'}</td><td className="num">{L.estimateComplete ? '' : 'at most '}{money(L.gross.estimated)}</td><td className="num" colSpan={2}>{L.gross.actual != null ? `${money(L.gross.actual)} actual` : `${money(L.gross.projected)} projected (not final)`}</td></tr>
          <tr className="strong"><td>Profit after overhead</td>{L.profit.estimated == null ? <td className="num muted" colSpan={3}>Not available: no overhead rate set (Job & clock → Costs)</td> : <><td className="num">{L.estimateComplete ? '' : 'at most '}{money(L.profit.estimated)} ({Math.round((L.margin.estimated ?? 0) * 100)}%)</td><td className="num" colSpan={2}>{L.profit.actual != null ? `${money(L.profit.actual)} (${Math.round((L.margin.actual ?? 0) * 100)}%) actual` : `${money(L.profit.projected ?? 0)} projected (not final)`}</td></>}</tr>
        </tbody>
      </table>
      {L.perHour.revenue != null && <p className="hint">{money(L.perHour.revenue)} of revenue per hour on the clock{L.perHour.profit != null ? `, ${money(L.perHour.profit)} profit per hour` : ''}.</p>}
      {L.missing.length > 0 && <p className={L.complete ? 'hint' : 'warn'}>{L.complete ? 'Noted: ' : 'Not final yet: '}{L.missing.join('; ')}.</p>}
      <button className="mini" onClick={() => void downloadText(`job costs ${key}.json`, JSON.stringify(ledgerExport(L, { key, name: project.name }), null, 1))}>Export job costs (JSON)</button>
      {job && <div className="checks"><label><input type="checkbox" checked={!!job.costingDone} onChange={(e) => void saveJob({ ...job, costingDone: e.target.checked })} /> Every cost recorded (the actual profit is final)</label>
        {L.gaps.filter((g) => !g.blocking).map((g) => <label key={g.kind}><input type="checkbox" checked={!!g.acknowledged} onChange={(e) => { const set = new Set<GapKind>(job.costAck ?? []); if (e.target.checked) set.add(g.kind); else set.delete(g.kind); void saveJob({ ...job, costAck: [...set] }); }} /> Acknowledged: {g.text.toLowerCase()}, on purpose (the actual profit stays not final until it is)</label>)}
      </div>}
      {L.overheadSet ? null : overheadNeedsConfirming(L.costs) ? <p className="warn">Overhead is saved as $0 an hour from before “not set” existed: confirm it under Job &amp; clock → Costs. Until then there’s no profit after overhead.</p> : null}
      <h4>Expenses and bills</h4>
      <table className="doc-table"><tbody>
        {expenses.sort((a, b) => (a.date ?? a.due ?? '').localeCompare(b.date ?? b.due ?? '')).map((e) => <tr key={e.id}><td>{e.date ?? `due ${e.due}`}</td><td>{e.vendor}{e.note ? `: ${e.note}` : ''} <span className="muted">({e.kind}{e.category ? `, ${categoryInfo[e.category].label}` : ', no category'}{e.purchaseId ? ', pays an order' : ''})</span></td><td className="num">{money(e.amount)}</td><td><button className="icon-btn" aria-label="Remove" onClick={() => void deleteExpense(e.id)}>×</button></td></tr>)}
      </tbody></table>
      {draft ? (
        <div className="grid3">
          <label>Kind <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Expense['kind'] })}><option value="material">Material</option><option value="subcontract">Subcontractor</option><option value="other">Other</option></select></label>
          <label>Amount ($, − for a refund) <input inputMode="decimal" value={draft.amount || ''} onChange={(e) => setDraft({ ...draft, amount: parseFloat(e.target.value) || 0 })} /></label>
          <label>Vendor <input value={draft.vendor ?? ''} onChange={(e) => setDraft({ ...draft, vendor: e.target.value })} /></label>
          <label>Paid on <input type="date" value={draft.date ?? ''} onChange={(e) => setDraft({ ...draft, date: e.target.value || undefined })} /></label>
          <label>Or due on <input type="date" value={draft.due ?? ''} onChange={(e) => setDraft({ ...draft, due: e.target.value || undefined })} /></label>
          <label>Cost category <select value={draft.category ?? ''} onChange={(e) => setDraft({ ...draft, category: (e.target.value || undefined) as CostCategory | undefined })}><option value="">Not assigned</option>{(Object.keys(categoryInfo) as CostCategory[]).map((k) => <option key={k} value={k}>{categoryInfo[k].label}</option>)}</select></label>
          <label>Pays the order <select value={draft.purchaseId ?? ''} onChange={(e) => setDraft({ ...draft, purchaseId: e.target.value || undefined })}><option value="">None</option>{purchases.map((x) => <option key={x.id} value={x.id}>{x.supplier}{x.confirmation ? ` #${x.confirmation}` : ''}</option>)}</select></label>
          <div className="order-actions"><button className="mini primary" disabled={!draft.amount || (!draft.date && !draft.due)} onClick={() => { void saveExpense(draft); setDraft(null); }}>Save</button><button className="mini" onClick={() => setDraft(null)}>Cancel</button></div>
        </div>
      ) : <button className="mini" onClick={() => setDraft(newExpense(key))}>+ Expense or bill</button>}
      <p className="hint">Labor at {money(L.costs.directLaborRate)}/h direct plus {L.overheadSet ? `${money(L.costs.overheadPerHour ?? 0)}/h overhead` : 'no overhead (not set up)'} (Job & clock → Costs), not the billing rate. QuickBooks stays the books of record: nothing here posts to it.</p>
    </section>
  );
}

function PurchasesSection() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const shop = useShop();
  const key = jobKeyOf(project);
  const list = useMemo(() => Object.values(shop.purchases).filter((x) => x.jobKey === key).sort((a, b) => a.createdAt - b.createdAt), [shop.purchases, key]);
  const fp = designFingerprint(project);
  const put = (x: Purchase, patch: Partial<Purchase>, note?: string) => { void savePurchase({ ...x, ...patch }); if (note) commit((p) => logActivity(p, 'order', note)); };
  const draftAll = () => {
    const have = list.filter((x) => x.status !== 'cancelled').map((x) => x.supplier);
    for (const x of requirements(project)) if (!have.some((h) => sameSupplier(h, x.supplier))) void savePurchase(x);
  };
  return (
    <section className="sheet-sec">
      <h3>Purchases</h3>
      <p className="hint">From what the design needs, supplier by supplier. Nothing is ordered from here: place each order as you do now, then record it so the job’s costs, schedule and dashboard know.</p>
      {list.map((x) => {
        const c = purchaseCost(x);
        const short = backorders(x);
        return (
          <details key={x.id} className="purchase">
            <summary><b>{x.supplier}</b> {purchaseStatusLabel[x.status]} · {money(c.amount)} <span className="muted">({c.basis})</span>{x.fingerprint !== fp && x.status !== 'received' && x.status !== 'cancelled' ? <span className="warn-text"> · from an earlier design</span> : null}{x.expectedOn ? ` · expected ${x.expectedOn}` : ''}</summary>
            <div className="grid3">
              <label>Status <select value={x.status} onChange={(e) => put(x, { status: e.target.value as PurchaseStatus, ...(e.target.value === 'ordered' && !x.orderedOn ? { orderedOn: today() } : {}) }, `${x.supplier}: ${purchaseStatusLabel[e.target.value as PurchaseStatus].toLowerCase()}`)}>{(Object.keys(purchaseStatusLabel) as PurchaseStatus[]).map((k) => <option key={k} value={k}>{purchaseStatusLabel[k]}</option>)}</select></label>
              <label>Cost category <select value={x.category ?? ''} onChange={(e) => put(x, { category: (e.target.value || undefined) as CostCategory | undefined })}><option value="">Not assigned</option>{(Object.keys(categoryInfo) as CostCategory[]).map((k) => <option key={k} value={k}>{categoryInfo[k].label}</option>)}</select></label>
              <label>Confirmation # <input defaultValue={x.confirmation ?? ''} onBlur={(e) => e.target.value !== (x.confirmation ?? '') && put(x, { confirmation: e.target.value || undefined })} /></label>
              <label>Ordered <input type="date" value={x.orderedOn ?? ''} onChange={(e) => put(x, { orderedOn: e.target.value || undefined })} /></label>
              <label>Expected <input type="date" value={x.expectedOn ?? ''} onChange={(e) => put(x, { expectedOn: e.target.value || undefined })} /></label>
              <label>Actual cost ($) <input inputMode="decimal" defaultValue={x.actualCost ?? ''} onBlur={(e) => { const v = parseFloat(e.target.value); put(x, { actualCost: Number.isFinite(v) ? v : undefined }); }} /></label>
            </div>
            <table className="doc-table"><thead><tr><th>Item</th><th className="num">Need</th><th className="num">Confirmed</th><th className="num">In</th><th className="num">Est.</th></tr></thead><tbody>
              {x.items.map((i) => <tr key={i.key}><td>{i.desc}</td><td className="num">{i.qty}{i.unit ? ` ${i.unit}` : ''}</td>
                <td className="num"><input aria-label={`Confirmed quantity of ${i.desc}`} inputMode="decimal" style={{ width: 56 }} defaultValue={i.confirmedQty ?? ''} onBlur={(e) => { const v = parseFloat(e.target.value); put(x, { items: x.items.map((y) => (y.key === i.key ? { ...y, confirmedQty: Number.isFinite(v) ? v : undefined } : y)) }); }} /></td>
                <td className="num">{i.receivedQty ?? 0}</td><td className="num">{money(i.estCost)}</td></tr>)}
            </tbody></table>
            {x.items.some((i) => i.confirmedQty != null && i.confirmedQty !== i.qty) && <p className="warn">Confirmed quantities differ from what the design needs: {x.items.filter((i) => i.confirmedQty != null && i.confirmedQty !== i.qty).map((i) => `${i.desc} (${i.confirmedQty} of ${i.qty})`).join('; ')}.</p>}
            {(x.status === 'ordered' || x.status === 'confirmed' || x.status === 'partial') && <button className="mini" onClick={() => put(receive(x, Object.fromEntries(short.map((s) => [s.key, s.short])), today()), {}, `${x.supplier}: everything in`)}>Everything came in</button>}
            {short.length > 0 && x.status === 'partial' && <p className="hint">Still to come: {short.map((s) => `${s.short} × ${s.desc}`).join('; ')}.</p>}
          </details>
        );
      })}
      <button className="mini" onClick={draftAll}>{list.length ? 'Add what’s missing from the design' : 'Draft purchases from the design'}</button>
    </section>
  );
}

/**
 * The estimate's cost, itemized by kind (costReconciliation.ts, 6.3): what each total includes, every
 * item's price status, and an incomplete estimate said plainly with the known subtotal.
 */
function ReconciliationSection() {
  const project = useStore((s) => s.project);
  const shop = useShop();
  const R = useMemo(() => reconcile(project, { ...defaultCosts(project), ...shop.costs }), [project, shop.costs]);
  const pc = (v: number) => `${Math.round(v * 1000) / 10}%`;
  return (
    <details className="sheet-sec">
      <summary>Cost reconciliation{R.complete ? '' : ' (incomplete)'}</summary>
      {!R.complete && <p className="warn">{R.caveat} Unpriced: {R.incomplete.map((x) => x.label).join('; ')}.</p>}
      <table className="doc-table money-table"><tbody>
        {R.categories.filter((c) => c.items).map((c) => <tr key={c.id} title={c.includes}><td>{c.label}{c.incomplete ? <span className="warn"> · {c.incomplete} unpriced</span> : null}</td><td className="num">{money(c.amount)}</td></tr>)}
        <tr className="strong"><td>Total estimated direct project cost{R.complete ? '' : ' (known subtotal)'}</td><td className="num">{money(R.directCost)}</td></tr>
        <tr><td>Allocated overhead ({R.overhead.basis})</td><td className="num">{money(R.overhead.amount)}</td></tr>
        <tr className="strong"><td>Customer selling price</td><td className="num">{money(R.price)}</td></tr>
        <tr><td>Estimated gross profit{R.complete ? '' : ', at most'}</td><td className="num">{money(R.grossProfit)} ({pc(R.grossMargin)})</td></tr>
        <tr><td>Estimated profit after overhead{R.complete ? '' : ', at most'}</td><td className="num">{R.profitAfterOverhead == null ? 'Not available: no overhead rate set (Job & clock → Costs)' : `${money(R.profitAfterOverhead)} (${pc(R.marginAfterOverhead ?? 0)})`}</td></tr>
      </tbody></table>
      <p className="hint">{R.definitions.directCost} Labor at cost {money(R.billing.atCost)}; at the bill rate it would be {money(R.billing.billed)} (method B’s pricing, not a cost). {R.ties.matchesQuote ? 'Ties to the quote’s own cost.' : 'Doesn’t tie to the quote’s cost: report this.'}</p>
      {R.furniture.length > 0 && <table className="doc-table money-table"><thead><tr><th>Furniture</th><th className="num">Standards (priced from)</th><th className="num">Engineering takeoff</th></tr></thead><tbody>
        {R.furniture.map((f) => <tr key={f.piece}><td>{f.piece}</td><td className="num">{money(f.standards.total)}</td><td className="num">{f.engineering.complete ? '' : 'at least '}{money(f.engineering.total)}</td></tr>)}
      </tbody></table>}
    </details>
  );
}
