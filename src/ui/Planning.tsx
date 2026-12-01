// The shop's planning on the Job & clock tab: its labor costs (apart from what customers are billed),
// estimated against actual over finished jobs with suggested changes to the labor standards (suggested
// only), and a plan of the coming weeks against the hours the shop and install crew have, with order-by
// dates and warnings. Installs already promised to a client are never moved by it.
import { useEffect, useMemo, useState } from 'react';
import { PHASES, jobHours, saveCapacity, saveCosts, savePlan, useShop, type ShopJob } from '../shop/shop';
import { defaultCosts, overheadNeedsConfirming, historyReport, laborSuggestions, type JobCategory, type Ledger } from '../model/ledger';
import { addDays, capacityOf, checkPlan, planPhaseLabel, planPhaseOf, suggestPlan, weekOf, type JobPlan, type PlanJob, type PlanPhase } from '../model/capacity';
import { loadLive, useLive } from './Dashboard';
import { Section } from './fields';
import { ownerOf, productionHoursPerWeek } from '../model/ownerTime';

const today = () => new Date().toISOString().slice(0, 10);
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

/** A shop job's key: its own, else the summary that names it. */
const keyOf = (j: ShopJob, sums: { jobKey: string; shopJobId?: string }[]) => j.jobKey ?? sums.find((s) => s.shopJobId === j.id)?.jobKey ?? j.id;

export function ShopPlanning() {
  const shop = useShop();
  const live = useLive();
  useEffect(() => { if (!useLive.getState().at && !useLive.getState().busy) void loadLive(); }, []);
  return (
    <section className="planning">
      <CostSettings />
      <Plan shop={shop} appts={live.appts} />
      <History shop={shop} />
    </section>
  );
}

function CostSettings() {
  const costs = useShop((s) => s.costs);
  const c = { ...defaultCosts(), ...costs };
  return (
    <Section title="Labor costs">
      <div className="grid2">
        <label>Direct labor, $ an hour <input inputMode="decimal" defaultValue={c.directLaborRate} onBlur={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v) && v >= 0) void saveCosts({ ...costs, directLaborRate: v }); }} /></label>
        <label>Overhead, $ an hour <input inputMode="decimal" placeholder="Not set" defaultValue={c.overheadPerHour ?? ''} onBlur={(e) => { const t = e.target.value.trim(); const v = parseFloat(t); if (!t) void saveCosts({ ...costs, overheadPerHour: null, overheadConfirmed: false }); else if (Number.isFinite(v) && v >= 0) void saveCosts({ ...costs, overheadPerHour: v, overheadConfirmed: true }); }} /></label>
      </div>
      {overheadNeedsConfirming({ ...defaultCosts(), ...costs }) && <p className="warn">Overhead is saved as $0 an hour, from before “not set” was separate from 0. Is that right? <button className="mini" onClick={() => void saveCosts({ ...costs, overheadPerHour: 0, overheadConfirmed: true })}>Yes, no overhead</button> <button className="mini" onClick={() => void saveCosts({ ...costs, overheadPerHour: null, overheadConfirmed: false })}>Not set yet</button></p>}
      <p className="hint">What an hour costs the shop (wages with taxes and insurance, then rent, tools and the rest spread over the hours), for each job’s actual profit. Separate from the billing rate on the Quote tab, which customers pay.</p>
    </Section>
  );
}

function Plan({ shop, appts }: { shop: ReturnType<typeof useShop.getState>; appts: import('../portal').Appointment[] }) {
  // One person: once the owner's hours are set (Business tab), shop and install work share them
  const cap = { ...capacityOf(shop.capacity), ...(shop.owner ? { ownerProductionHoursPerWeek: productionHoursPerWeek(ownerOf(shop.owner)).hours } : {}) };
  const sums = Object.values(shop.summaries);
  const active = Object.values(shop.jobs).filter((j) => j.status === 'active');
  const jobs: PlanJob[] = useMemo(() => active.map((j) => {
    const key = keyOf(j, sums);
    const s = sums.find((x) => x.jobKey === key);
    const h = jobHours(j.id, shop);
    const left: Record<PlanPhase, number> = { shop: 0, finish: 0, install: 0 };
    for (const ph of PHASES) left[planPhaseOf(ph)] += Math.max(0, (j.estByPhase?.[ph] ?? 0) - (h.byPhase[ph] ?? 0));
    if (!j.estByPhase) left.shop = Math.max(0, j.estHours - h.total);
    return { jobKey: key, name: j.name, left, signed: s?.sales === 'signed', released: !!s?.released, installs: appts.filter((a) => a.kind === 'install' && s?.folderId && a.folder?.id === s.folderId).map((a) => a.start.slice(0, 10)), purchases: Object.values(shop.purchases).filter((x) => x.jobKey === key) };
  }), [active, sums, shop, appts]);
  const result = useMemo(() => checkPlan(jobs, shop.plans, cap, today()), [jobs, shop.plans, cap]);
  const [open, setOpen] = useState<string | null>(null);
  const put = (p: JobPlan) => void savePlan({ ...p, updatedAt: Date.now() });
  return (
    <Section title="Plan">
      <div className="grid3">
        <label>Shop hours a week <input inputMode="decimal" defaultValue={cap.shopHoursPerWeek} onBlur={(e) => { const v = parseFloat(e.target.value); if (v > 0) void saveCapacity({ ...shop.capacity, shopHoursPerWeek: v }); }} /></label>
        <label>Install hours a week <input inputMode="decimal" defaultValue={cap.installHoursPerWeek} onBlur={(e) => { const v = parseFloat(e.target.value); if (v > 0) void saveCapacity({ ...shop.capacity, installHoursPerWeek: v }); }} /></label>
      </div>
      <details><summary className="hint">Suppliers’ lead times (days)</summary><div className="grid3">{Object.entries(cap.leadDays).map(([k, v]) => <label key={k}>{k} <input inputMode="decimal" defaultValue={v} onBlur={(e) => { const n = parseFloat(e.target.value); if (n >= 0) void saveCapacity({ ...shop.capacity, leadDays: { ...cap.leadDays, [k]: n } }); }} /></label>)}</div></details>
      <table className="doc-table">
        <thead><tr><th>Job</th><th className="num">Shop h left</th><th className="num">Install h left</th><th>Planned</th><th /></tr></thead>
        <tbody>{jobs.map((j) => {
          const p = shop.plans[j.jobKey.replace(/[^A-Za-z0-9_-]/g, '_')] ?? shop.plans[j.jobKey];
          return (
            <tr key={j.jobKey}>
              <td>{j.name}{!j.signed ? <span className="muted"> (not signed)</span> : !j.released ? <span className="muted"> (not released)</span> : null}{j.installs.length ? <span className="muted"> · install promised {j.installs[0]}</span> : null}</td>
              <td className="num">{Math.round(j.left.shop + j.left.finish)}</td><td className="num">{Math.round(j.left.install)}</td>
              <td>{p ? p.phases.map((x) => `${planPhaseLabel[x.phase]} ${x.start}, ${x.weeks} wk`).join(' · ') : <span className="muted">not planned</span>}</td>
              <td><button className="mini" onClick={() => setOpen(open === j.jobKey ? null : j.jobKey)}>{p ? 'Change' : 'Plan'}</button>{!p && <button className="mini" onClick={() => put(suggestPlan(j, cap, addDays(today(), 7)))}>Suggest</button>}</td>
            </tr>
          );
        })}</tbody>
      </table>
      {open && (() => {
        const j = jobs.find((x) => x.jobKey === open)!;
        const p: JobPlan = shop.plans[open.replace(/[^A-Za-z0-9_-]/g, '_')] ?? shop.plans[open] ?? { jobKey: open, jobName: j.name, phases: [], updatedAt: 0 };
        const setPhase = (ph: PlanPhase, patch: { start?: string; weeks?: number } | null) => put({ ...p, phases: patch ? [...p.phases.filter((x) => x.phase !== ph), { phase: ph, start: patch.start ?? p.phases.find((x) => x.phase === ph)?.start ?? weekOf(today()), weeks: patch.weeks ?? p.phases.find((x) => x.phase === ph)?.weeks ?? 1 }].sort((a, b) => a.start.localeCompare(b.start)) : p.phases.filter((x) => x.phase !== ph) });
        return (
          <div className="plan-edit">
            <h4>{j.name}</h4>
            {(['shop', 'finish', 'install'] as PlanPhase[]).map((ph) => { const x = p.phases.find((y) => y.phase === ph); return (
              <div key={ph} className="grid3">
                <label>{planPhaseLabel[ph]} from <input type="date" value={x?.start ?? ''} onChange={(e) => setPhase(ph, e.target.value ? { start: weekOf(e.target.value) } : null)} /></label>
                <label>Weeks <input type="number" min={1} value={x?.weeks ?? ''} onChange={(e) => setPhase(ph, { weeks: Math.max(1, +e.target.value || 1) })} disabled={!x} /></label>
              </div>
            ); })}
            <p className="hint">Planned by hand. Installs on the calendar stay where they are; this only checks against them.</p>
          </div>
        );
      })()}
      {result.warnings.length > 0 && <ul className="qa-list">{result.warnings.map((w, i) => <li key={i} className="qa-block">{w.text}</li>)}</ul>}
      {result.orderBy.length > 0 && <><h4>Order by</h4><ul className="qa-list">{result.orderBy.map((o, i) => <li key={i} className={o.late ? 'qa-block' : ''}>{o.by}: {o.supplier} for {jobs.find((j) => j.jobKey === o.jobKey)?.name}</li>)}</ul></>}
      {result.weeks.length > 0 && (
        <table className="doc-table">
          <thead><tr><th>Week of</th><th className="num">Shop h</th><th className="num">Install h</th><th>Jobs</th></tr></thead>
          <tbody>{result.weeks.map((w) => <tr key={w.week} className={w.shop > w.shopCap + 0.5 || w.install > w.installCap + 0.5 ? 'warn-text' : ''}><td>{w.week}</td><td className="num">{Math.round(w.shop)} / {w.shopCap}</td><td className="num">{Math.round(w.install)} / {w.installCap}</td><td>{[...new Set(w.jobs.map((x) => x.name))].join(', ')}</td></tr>)}</tbody>
        </table>
      )}
    </Section>
  );
}

function History({ shop }: { shop: ReturnType<typeof useShop.getState> }) {
  const [by, setBy] = useState<keyof JobCategory>('kind');
  const sums = Object.values(shop.summaries);
  const costs = { ...defaultCosts(), ...shop.costs };
  const items = Object.values(shop.jobs).filter((j) => j.status === 'done' && j.costingDone).map((j) => {
    const key = keyOf(j, sums);
    const s = sums.find((x) => x.jobKey === key);
    const actualMat = Object.values(shop.expenses).filter((e) => e.jobKey === key && e.date && e.kind === 'material').reduce((t, e) => t + e.amount, 0) + Object.values(shop.purchases).filter((x) => x.jobKey === key && x.actualCost != null).reduce((t, x) => t + x.actualCost!, 0);
    const h = jobHours(j.id, shop).total;
    // A light ledger from the shop job's own numbers: enough to compare estimated with actual
    const ledger = { complete: true, estimate: { hours: j.estHours }, frozen: undefined, est: { materials: j.materials, extras: 0 }, actual: { hours: h, materials: actualMat, labor: h * costs.directLaborRate } } as unknown as Ledger;
    return { name: j.name, category: s?.category ?? { construction: 'faceframe', finish: 'paint', kind: 'Built-ins', method: 'saw' } as JobCategory, ledger };
  });
  const rows = historyReport(items, by);
  const sug = laborSuggestions(rows);
  return (
    <Section title="Estimated against actual">
      <label>Compare by <select value={by} onChange={(e) => setBy(e.target.value as keyof JobCategory)}><option value="kind">What it is</option><option value="construction">Construction</option><option value="finish">Finish</option><option value="method">Cut on</option></select></label>
      {rows.length ? (
        <table className="doc-table">
          <thead><tr><th /><th className="num">Jobs</th><th className="num">Hours est. / actual</th><th className="num">Materials est. / actual</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.group}><td>{r.group}</td><td className="num">{r.jobs}</td><td className="num">{Math.round(r.estHours)} / {Math.round(r.actualHours)} ({Math.round((r.hoursRatio - 1) * 100)}%)</td><td className="num">{money(r.estMaterials)} / {money(r.actualMaterials)}</td></tr>)}</tbody>
        </table>
      ) : <p className="hint">Finished jobs with every cost recorded (a job’s Clients page, Costs and profit) are compared here.</p>}
      {sug.length > 0 && <><h4>Suggested (not applied)</h4><ul>{sug.map((x) => <li key={x.group}>{x.text}</li>)}</ul><p className="hint">The labor standards only change when you change them (Quote tab, Shop standards).</p></>}
    </Section>
  );
}
