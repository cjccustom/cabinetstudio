import { defaultFinishing } from '../model/finishing';
import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { BackSheetsNote } from './BackSheetsNote';
import { saveHeight, useShop } from '../shop/shop';
import { ballpark, categoryLabel, categoryOf, comparableQuote, featureLabel, rateCardOf, type Band, type BallparkCategory, type BallparkFeature } from '../model/ballpark';
import { interiorPresets, interiorUnits, isInterior, newInterior, type InteriorUnit, type QuoteExtra, finishingGap } from '../model/quote';
import { paintCostOf, paintCostRates, paintModeOf, heightOf, highWork, electricianLabel, electricianScopeOf, type HeightSettings } from '../model/quote';
import { lightingJobOf, lightingParts } from '../model/cabinetLighting';
import { calcOf, calculatedLines, furnitureCalcFor, priceStatus, toCurrentCalc, type PriceStatus } from '../model/quote';

const priceTitle: Record<PriceStatus, string> = { verified: 'From a supplier’s list or quote, or a price you set', estimate: 'Worked out from rates or an allowance', excluded: 'Left out of the price on purpose', missing: 'No price yet: counted as $0, so costs and profit are incomplete', customer: 'The customer supplies it: $0 to the shop', 'no cost': 'Genuinely costs nothing (the reason is noted)' };
import { defaultStandards, groupLabel, lineKey, newExtra, paintEstimate, paintLineLabel, paintRates, type Group, priceQuote, quoteOf, scopeItems, type LaborStandards, type QuoteSettings, type Workload, extraFinishes } from '../model/quote';
import { Field, Section } from './fields';
import { QuoteRendering } from './Rendering';
import { FurnitureSection } from './Furniture';
import { optionNames, optionPrices } from '../model/proposal';
import { proposalLines } from '../model/client';
import { jobRooms } from '../model/rooms';
import { eff } from '../model/parts';
import { capability, type Downloads } from '../runtime';
import { pricingFileName, pricingXlsx } from '../export/pricingWorkbook';
import { XLSX_TYPE } from '../export/xlsx';
import { isAuto, defaultFinalLabel, paymentSchedule, paymentsOf, type PaymentStep } from '../model/schedule';
import { cardOf, checkDiscountOf, payWayLabel, payWaysOf } from '../model/payDiscount';
import type { PayWay } from '../model/quote';
import { quoteTotals } from '../model/client';
import { defaultSupplies, driverLabel, newSupply, supplyLines, type SupplyDriver, type SupplyItem } from '../model/supplies';

const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;

function useQuote() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const q = quoteOf(project);
  const set = (patch: Partial<QuoteSettings>) => commit((p) => ({ ...p, quote: { ...quoteOf(p), ...patch } }));
  // The shop's work-at-height prices are shared by every job: a change there reprices this one too
  const shopHeight = useShop((s) => s.height);
  const result = useMemo(() => priceQuote(project), [project, shopHeight]); // eslint-disable-line react-hooks/exhaustive-deps
  return { project, q, set, result };
}

function Num({ id, label, value, onChange, step = '1', suffix }: { id: string; label: string; value: number; onChange: (v: number) => void; step?: string; suffix?: string }) {
  return (
    <Field label={suffix ? `${label} (${suffix})` : label} htmlFor={id}>
      <input id={id} inputMode="decimal" step={step} value={Number.isFinite(value) ? +value.toFixed(4) : ''} onChange={(e) => onChange(parseFloat(e.target.value) || 0)} />
    </Field>
  );
}

/** A number shown as text; click to type your own. Enter or leaving the box saves it. */
function EditNum({ value, onSave, digits, prefix = '', label }: { value: number; onSave: (v: number) => void; digits: number; prefix?: string; label: string }) {
  const [editing, setEditing] = useState(false);
  if (!editing) {
    return <button className="cell-edit" title="Click to set your own" aria-label={label} onClick={() => setEditing(true)}>{prefix}{digits ? value.toFixed(digits) : Math.round(value).toLocaleString('en-US')}</button>;
  }
  const done = (t: string) => {
    setEditing(false);
    const v = parseFloat(t.replace(/[$,]/g, ''));
    if (Number.isFinite(v) && v >= 0 && Math.abs(v - value) > 1e-6) onSave(v);
  };
  return <input className="cell-input" autoFocus aria-label={label} inputMode="decimal" defaultValue={digits ? value.toFixed(digits) : Math.round(value)}
    onBlur={(e) => done(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done((e.target as HTMLInputElement).value); if (e.key === 'Escape') setEditing(false); }} />;
}

/** Text shown as text; click to change it. */
function EditText({ value, onSave, label, multiline }: { value: string; onSave: (v: string) => void; label: string; multiline?: boolean }) {
  const [editing, setEditing] = useState(false);
  if (!editing) return <button className="cell-edit text-edit" title="Click to change the wording" aria-label={label} onClick={() => setEditing(true)}>{value || '—'}</button>;
  const done = (t: string) => { setEditing(false); if (t !== value) onSave(t); };
  const keys = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done((e.target as HTMLInputElement).value); }
    if (e.key === 'Escape') setEditing(false);
  };
  return multiline
    ? <textarea className="text-input" autoFocus aria-label={label} defaultValue={value} rows={3} onBlur={(e) => done(e.target.value)} onKeyDown={keys} />
    : <input className="text-input" autoFocus aria-label={label} defaultValue={value} onBlur={(e) => done(e.target.value)} onKeyDown={keys} />;
}

/** Set or clear one entry of a keyed map in the quote settings. */
function keyed<T>(map: Record<string, T> | undefined, key: string, v: T | undefined): Record<string, T> | undefined {
  const next = { ...map };
  if (v === undefined) delete next[key]; else next[key] = v;
  return Object.keys(next).length ? next : undefined;
}

/* ---------- Left: how the job is priced ---------- */

export function QuoteInputs() {
  const { project, q, set } = useQuote();
  const commit = useStore((s) => s.commit);
  const pe = useMemo(() => paintEstimate(project, q), [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const mode = paintModeOf(project, q);
  const pc = paintCostOf(q);
  const setPc = (patch: Partial<typeof paintCostRates>) => set({ paintCost: { ...q.paintCost, ...patch } });
  const setStd = (patch: Partial<LaborStandards>) => set({ standards: { ...q.standards, ...patch } });
  const stdFields: [keyof LaborStandards, string][] = [
    ['jobSetup', 'Drawings, ordering, setup (per job)'], ['perBox', 'Case (per cabinet)'], ['tallBox', 'Tall case extra'], ['faceFrame', 'Face frame (per cabinet)'],
    ['perOpening', 'Per face frame opening'], ['perDoor', 'Per door'], ['perDrawer', 'Per drawer'], ['insetFactor', 'Inset multiplier (×)'], ['stainShop', 'Stain grade, shop work (×)'], ['stainInstall', 'Stain grade, install & trim (×)'],
    ['perShelf', 'Per shelf'], ['shelfFront', 'Per applied shelf front'], ['cofferLayout', 'Coffers: layout & prep (per ceiling)'], ['cofferInstallPerFt', 'Coffer beams & fascia, install, per ft'], ['cofferCrownPerCoffer', 'Crown per coffer'], ['cofferPrepPerCoffer', 'Coffer joinery & paint prep, per coffer'], ['soffitPanel', 'Per soffit underside panel'], ['basePiece', 'Per baseboard / skirt piece'], ['archCut', 'Per arched cut'], ['endPanel', 'Per end panel'], ['extendedStile', 'Per extended stile'], ['woodTop', 'Per wood top / seat'],
    ['woodTopPerSqFt', 'Wood top per sq ft'], ['moldingPerFt', 'Moulding prep per ft'], ['beadboardPerSqFt', 'Beadboard per sq ft'],
    ['installPerBox', 'Install per cabinet'], ['installTall', 'Install tall extra'], ['installDay', 'Per install day (load-in, cleanup)'],
    ['moldingInstallPerFt', 'Moulding install per ft'], ['pullInstall', 'Per pull/knob'], ['fingerPull', 'Per finger pull (routed)'], ['seamBatten', 'Per seam batten'], ['topEdge', 'Wood top edge profile, per top'], ['kickBase', 'Separate toe kick base, per cabinet'], ['pilaster', 'Per pilaster'], ['installPilaster', 'Install per pilaster'], ['floatingShelf', 'Per floating shelf'], ['shelfFinishedEnd', 'Per finished shelf end'], ['installFloatingShelf', 'Install per floating shelf'], ['mantelBuild', 'Mantel: legs, frieze & shelf'], ['mantelPilasters', 'Mantel pilaster legs'], ['mantelCorbel', 'Per corbel'], ['mantelPediment', 'Per pediment'], ['mantelUpper', 'Overmantel: upper pilasters & panel'], ['installMantelUpper', 'Install overmantel'], ['chimneyFraming', 'Faux chimney framing & skin'], ['mantelBaseWrap', 'Base wrap at a mantel'], ['fireboxFraming', 'Firebox layout & framing'], ['installMantel', 'Install per mantel'], ['installDoor', 'Install interior door'], ['hangSlab', 'Fit & hang a slab (extra)'],
  ];
  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Pricing method">
          <div className="seg" role="radiogroup" aria-label="Pricing method">
            <button role="radio" aria-checked={q.method === 'multiplier'} className={q.method === 'multiplier' ? 'on' : ''} onClick={() => set({ method: 'multiplier' })}>Cost × multiplier</button>
            <button role="radio" aria-checked={q.method === 'rate'} className={q.method === 'rate' ? 'on' : ''} onClick={() => set({ method: 'rate' })}>Hourly rate + markup</button>
          </div>
          <div className="grid2" style={{ marginTop: 8 }}>
            <Num id="q-cost" label="Your labor cost" suffix="$/hr" value={q.laborCost} onChange={(v) => set({ laborCost: v })} />
            <Num id="q-mult" label="Multiplier" suffix="×" step="0.05" value={q.multiplier} onChange={(v) => set({ multiplier: v })} />
            <Num id="q-rate" label="Billing rate" suffix="$/hr" value={q.billRate} onChange={(v) => set({ billRate: v })} />
            <Num id="q-mup" label="Material markup" suffix="%" value={q.materialMarkup * 100} onChange={(v) => set({ materialMarkup: v / 100 })} />
          </div>
          <p className="hint">Cost × multiplier: (materials + hours × labor cost) × multiplier. Hourly rate: hours × rate + materials × (1 + markup). Both are shown in the breakdown.</p>
        </Section>

        <Section title="Workload">
          <div className="seg" role="radiogroup" aria-label="Workload">
            {(['full', 'normal', 'light'] as Workload[]).map((w) => (
              <button key={w} role="radio" aria-checked={q.workload === w} className={q.workload === w ? 'on' : ''} onClick={() => set({ workload: w })}>
                {w === 'full' ? 'Booked up' : w === 'normal' ? 'Normal' : 'Need work'}
              </button>
            ))}
          </div>
          <div className="grid3" style={{ marginTop: 8 }}>
            {(['full', 'normal', 'light'] as Workload[]).map((w) => (
              <Num key={w} id={`q-wl-${w}`} label={w === 'full' ? 'Booked' : w === 'normal' ? 'Normal' : 'Need work'} suffix="%" value={q.workloadAdj[w] * 100} onChange={(v) => set({ workloadAdj: { ...q.workloadAdj, [w]: v / 100 } })} />
            ))}
          </div>
          <p className="hint">Raise the price when you’re booked and sharpen it when you need the job, by a set amount each time.</p>
        </Section>

        <Section title="Prices to fill in">
          <div className="grid2">
            <Num id="q-eagle" label="Eagle prices, up or down" suffix="%" value={q.eagleAdjust * 100} onChange={(v) => set({ eagleAdjust: v / 100 })} />
            <Num id="q-bb" label="Beadboard sheet" suffix="$" value={q.beadboardSheet} onChange={(v) => set({ beadboardSheet: v })} />
            <Num id="q-cfs" label="Coffer stock, prepped" suffix="$/ft" value={q.cofferStockPerFt} onChange={(v) => set({ cofferStockPerFt: v })} />
            <Num id="q-cfb" label="Coffer blocking & fasteners" suffix="$/ft" value={q.cofferSundriesPerFt} onChange={(v) => set({ cofferSundriesPerFt: v })} />
            <Num id="q-brk" label="Shelf brackets" suffix="$ / 8-pack" value={q.shelfBracketPack} onChange={(v) => set({ shelfBracketPack: v })} />
            <Num id="q-rod" label="Closet rod, 8' length" suffix="$" value={q.closetRod8ft} onChange={(v) => set({ closetRod8ft: v })} />
            <Num id="q-lift" label="Lift system (Aventos HK top), per door" suffix="$" value={q.liftKit ?? 0} onChange={(v) => set({ liftKit: v })} />
            <Num id="q-sock" label="Rod sockets, pair" suffix="$" value={q.rodSockets} onChange={(v) => set({ rodSockets: v })} />
            <Num id="q-cush" label="Seat cushions" suffix="$/sq ft" value={q.cushionPerSqFt} onChange={(v) => set({ cushionPerSqFt: v })} />
          </div>
          <p className="hint">Plywood, maple and A&amp;M mouldings come from their own tabs. Blum hinges, slides and clips are priced from Woodworker Express’s price list. Floating shelf brackets are the <a href="https://www.amazon.com/dp/B088PQTYJT" target="_blank" rel="noreferrer">Amazon bracket</a>, 2" shorter than the shelf is deep. Eagle doors, fronts and drawer boxes are priced piece by piece from your 2026 Eagle orders (paint-grade maple, 5-piece). Raise the percentage after a price increase or for a pricier species.</p>
        </Section>

        <SuppliesEditor />

        <Section title="Painting & finishing">
          {finishingGap(project) && <p className="warn" role="alert">{finishingGap(project)} The proposal can’t be published until this is settled.</p>}
          <div className="seg" role="group" aria-label="When it's painted">
            {([['prefinish', 'Prefinished'], ['site', 'Site finished'], ['none', 'Not in contract']] as const).map(([k, label]) => (
              <button key={k} className={(q.paintWhen ?? 'prefinish') === k ? 'on' : ''} aria-pressed={(q.paintWhen ?? 'prefinish') === k} onClick={() => set({ paintWhen: k === 'prefinish' ? undefined : k })}>{label}</button>
            ))}
          </div>
          <p className="hint">{q.paintWhen === 'none' ? 'Painting is left off the agreement: the customer’s painter, or by others.' : q.paintWhen === 'site' ? 'Painted on site after install. ' : 'Sprayed before install. '}{q.paintWhen !== 'none' && <>On the agreement as “{paintLineLabel(q)}”; click the line or its price on the right to change either.</>}</p>
          {project.settings.finish === 'stain' && (
            <div className="seg" role="group" aria-label="Stain or clear" style={{ marginTop: 6 }}>
              {([['stain', 'Stained and clear coated'], ['clear', 'Clear coat only (natural)']] as const).map(([k, label]) => (
                <button key={k} className={(q.stainCoat ?? 'stain') === k ? 'on' : ''} aria-pressed={(q.stainCoat ?? 'stain') === k} onClick={() => set({ stainCoat: k === 'stain' ? undefined : k })}>{label}</button>
              ))}
            </div>
          )}
          <FinishingText />
          {q.paintWhen !== 'none' && <div className="seg" role="group" aria-label="How painting is priced" style={{ marginTop: 6 }}>
            {([['quote', 'Painter’s quote'], ['estimate', 'Estimate'], ['allowance', 'Allowance']] as const).map(([k, label]) => (
              <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => set({ paintMode: k })}>{label}</button>
            ))}
          </div>}
          {q.paintWhen !== 'none' && q.linePrices?.painting != null && <p className="warn">You set painting at {money(q.linePrices.painting)} on the agreement; that’s used in place of the price below. <button className="mini" onClick={() => set({ linePrices: keyed(q.linePrices, 'painting', undefined) })}>Use the calculated price</button></p>}
          {q.paintWhen !== 'none' && mode === 'quote' && (
            <>
              <div className="grid2" style={{ marginTop: 8 }}>
                <Num id="q-paint" label="Painter’s price" suffix="$" value={q.painter} onChange={(v) => set({ painter: v })} />
                <Num id="q-pmup" label="Markup" suffix="%" value={q.painterMarkup * 100} onChange={(v) => set({ painterMarkup: v / 100 })} />
              </div>
              <p className="hint">Leave at $0 when the customer deals with the painter directly. Without her quote yet, {pe.legacy ? <>the estimate for this job is {money(pe.amount)}</> : <>her price should come to about {money(pe.cost)}</>}.</p>
            </>
          )}
          {q.paintWhen !== 'none' && mode === 'estimate' && !pe.legacy && (
            <>
              <div className="grid3" style={{ marginTop: 8 }}>
                <Num id="q-pc-setup" label="Setup, per job" suffix="$" value={pc.setup} onChange={(v) => setPc({ setup: v })} />
                <Num id="q-pc-front" label="Each door, drawer front or end panel" suffix="$" value={pc.perFront} onChange={(v) => setPc({ perFront: v })} />
                <Num id="q-pc-int" label="Painted open interior, per sq ft" suffix="$" value={pc.perInteriorSqFt} onChange={(v) => setPc({ perInteriorSqFt: v })} />
                <Num id="q-pc-sq" label={`Cabinet face, first ${pc.firstSqFt} sq ft`} suffix="$/sq ft" value={pc.perSqFt} onChange={(v) => setPc({ perSqFt: v })} />
                <Num id="q-pc-first" label="Full rate up to" suffix="sq ft" value={pc.firstSqFt} onChange={(v) => setPc({ firstSqFt: v })} />
                <Num id="q-pc-after" label="Cabinet face beyond that" suffix="$/sq ft" value={pc.perSqFtAfter} onChange={(v) => setPc({ perSqFtAfter: v })} />
              </div>
              <div className="grid2">
                <Num id="q-pmup2" label="Your markup on her price" suffix="%" value={q.painterMarkup * 100} onChange={(v) => set({ painterMarkup: v / 100 })} />
              </div>
              <p className="hint">{pe.fronts} fronts and panels, {Math.round(pe.sqft)} sq ft of cabinet face{pe.interior > 0 ? `, ${Math.round(pe.interior)} sq ft of open sections painted inside` : ''}. Her price, about <strong>{money(pe.cost)}</strong>; to the customer <strong>{money(pe.amount)}</strong>{q.painterMarkup ? ` with your ${Math.round(q.painterMarkup * 100)}%` : ' (no markup set)'}.</p>
              <p className="hint">Her rates are fitted to her quotes on Fine ($1,400), Crossen ($4,000), Weisberg ($3,985 with the table and bench) and Pope ($5,600 with the walls and trim), within about 5% of each. Room walls and existing trim aren't in it: add them under Interior work or Additional work.{q.paintCost && Object.keys(q.paintCost).length ? <> <button className="link-btn" onClick={() => set({ paintCost: undefined })}>Back to the fitted rates</button></> : null}</p>
            </>
          )}
          {q.paintWhen !== 'none' && mode === 'estimate' && pe.legacy && (
            <>
              <p className="warn">This proposal went out with the earlier painting rates, so they’re kept here and its price doesn’t change. <button className="link-btn" onClick={() => commit((p) => toCurrentCalc(p, 'paint'))}>Use the new estimate from her quotes</button></p>
              <div className="grid2" style={{ marginTop: 8 }}>
                <Num id="q-ppf" label="Per door, drawer front or end panel" suffix="$" value={q.paintPerFront ?? paintRates.perFront} onChange={(v) => set({ paintPerFront: v })} />
                <Num id="q-pps" label="Per sq ft of cabinet face" suffix="$" value={q.paintPerSqFt ?? paintRates.perSqFt} onChange={(v) => set({ paintPerSqFt: v })} />
                {pe.interior > 0 && <Num id="q-ppi" label="Per sq ft of painted open interior" suffix="$" value={q.paintPerInteriorSqFt ?? paintRates.perInteriorSqFt} onChange={(v) => set({ paintPerInteriorSqFt: v })} />}
              </div>
              <p className="hint">{pe.fronts} fronts and panels, {Math.round(pe.sqft)} sq ft of cabinet face{pe.interior > 0 ? `, ${Math.round(pe.interior)} sq ft of open sections painted inside (scuff, bonding primer, paint)` : ''}: <strong>{money(pe.amount)}</strong> to the customer. {q.paintWhen === 'site' ? 'Starting rates are from your prefinishing prices; set your own for site finishing.' : 'Starting rates fit your past prefinishing prices; Massachusetts cabinet painters run about $90 to $175 a door.'}</p>
            </>
          )}
          {q.paintWhen !== 'none' && mode === 'allowance' && (
            <>
              <div className="grid2" style={{ marginTop: 8 }}>
                <Num id="q-pal" label="Painting allowance" suffix="$" value={q.paintAllowance ?? 0} onChange={(v) => set({ paintAllowance: v })} />
              </div>
              <p className="hint">A flat amount on the agreement as an allowance. The estimate for this job is {money(pe.amount)}{pe.legacy ? '' : ` (her price about ${money(pe.cost)})`}.</p>
            </>
          )}
          {q.paintWhen !== 'none' && <ExtraColors />}
        </Section>

        <ElectricianSection />

        <HeightSection />

        <details className="overrides">
          <summary>Labor standards (hours)</summary>
          <p className="hint">Time per item for a typical job. Calibrate these as you track real jobs.</p>
          <div className="grid2">
            {stdFields.map(([k, label]) => (
              <Num key={k} id={`q-std-${k}`} label={label} step="0.05" value={q.standards[k] ?? 0} onChange={(v) => setStd({ [k]: v })} />
            ))}
          </div>
          <button className="mini" onClick={() => set({ standards: defaultStandards })}>Reset to defaults</button>
        </details>
      </div>
    </aside>
  );
}

/* ---------- Center: the math ---------- */

export function QuoteBreakdown() {
  const { q, set, result: r } = useQuote();
  const setOverride = (k: 'hourOverrides' | 'costOverrides', line: { group: Group; label: string }, v: number | undefined) => {
    const next = { ...q[k] };
    if (v == null) delete next[lineKey(line)]; else next[lineKey(line)] = v;
    set({ [k]: Object.keys(next).length ? next : undefined });
  };
  const missing = r.materials.filter((m) => m.missing);
  const mark = (k: 'customerSupplied' | 'noCostLines', line: { group: Group; label: string }, note: string | undefined) => {
    const next = { ...q[k] };
    if (note == null) delete next[lineKey(line)]; else next[lineKey(line)] = note;
    set({ [k]: Object.keys(next).length ? next : undefined });
  };
  const exclude = (line: { group: Group; label: string }, reason: string | undefined) => {
    const next = { ...q.excludedLines };
    if (reason == null) delete next[lineKey(line)]; else next[lineKey(line)] = reason;
    set({ excludedLines: Object.keys(next).length ? next : undefined });
  };
  return (
    <main className="stage cut-stage">
      <section className="quote-summary">
        <div className="qs-card"><span className="qs-label">Your cost</span><span className="qs-num">{money(r.cost)}</span><span className="muted">{(r.shopHours + r.installHours).toFixed(1)} hrs at ${q.laborCost} + materials {money(r.materialCost)}</span></div>
        <div className={`qs-card${q.method === 'multiplier' ? ' on' : ''}`}><span className="qs-label">Cost × {q.multiplier}</span><span className="qs-num">{money(r.groups.reduce((t, g) => t + g.methodA, 0))}</span><span className="muted">before workload and extras</span></div>
        <div className={`qs-card${q.method === 'rate' ? ' on' : ''}`}><span className="qs-label">${q.billRate}/hr + {pct(q.materialMarkup)}</span><span className="qs-num">{money(r.groups.reduce((t, g) => t + g.methodB, 0))}</span><span className="muted">before workload and extras</span></div>
        <div className="qs-card total"><span className="qs-label">Quote</span><span className="qs-num">{money(r.total)}</span><span className="muted">{r.cost ? `${Math.round((1 - r.cost / Math.max(r.total, 1)) * 100)}% margin over your cost` : ''}</span></div>
      </section>
      {missing.length > 0 && (
        <p className="warn">Missing prices, counted as $0: {missing.map((m) => m.label).join(', ')}. Fill them in on the left so the quote isn’t short.</p>
      )}
      <BackSheetsNote compact />

      <p className="hint">Click any hours or cost to set your own number; it’s used in place of the estimate until you go back to it. Each material says where its price stands: verified (a supplier’s list or quote, or a price you set), estimate, excluded (left out on purpose) or missing.</p>
      <section className="mat-block">
        <header><h2>Labor</h2><span className="muted">{r.shopHours.toFixed(1)} shop hrs · {r.installHours.toFixed(1)} install hrs</span></header>
        <div className="table-wrap">
          <table className="ff-table">
            <thead><tr><th>Item</th><th>For</th><th className="num">Qty</th><th className="num">Hrs each</th><th className="num">Hours</th></tr></thead>
            <tbody>
              {r.hours.map((h, i) => (
                <tr key={i} className={h.estimated != null ? 'overridden' : ''}>
                  <td>{h.label}{h.install && <span className="tag-install">install</span>}{h.estimated != null && <span className="note">estimate {h.estimated.toFixed(1)} h · <button className="link-btn" onClick={() => setOverride('hourOverrides', h, undefined)}>use it</button></span>}</td>
                  <td className="muted">{groupLabel[h.group]}</td><td className="num">{+h.qty.toFixed(1)}</td><td className="num">{h.each}</td>
                  <td className="num"><EditNum value={h.hours} digits={1} label={`Hours for ${h.label}`} onSave={(v) => setOverride('hourOverrides', h, v)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mat-block">
        <header><h2>Materials</h2><span className="muted">at your cost, + {pct(r.tax)} sales tax {money(r.materialCost)}</span></header>
        <div className="table-wrap">
          <table className="ff-table">
            <thead><tr><th>Item</th><th>For</th><th>Quantity</th><th className="num">Cost</th></tr></thead>
            <tbody>
              {r.materials.map((m, i) => (
                <tr key={i} className={m.missing ? 'missing' : m.estimated != null ? 'overridden' : ''}>
                  <td>{m.label}<span className={`price-tag ${priceStatus(m)}`} title={priceTitle[priceStatus(m)]}>{priceStatus(m)}</span>{m.missing && <span className="note">{m.missing}</span>}
                    {m.excluded && <span className="note">Left out: {m.excluded}{q.excludedLines?.[lineKey(m)] != null && <> · <button className="link-btn" onClick={() => exclude(m, undefined)}>put it back</button></>}</span>}
                    {m.customer && <span className="note">Customer supplies: {m.customer} · <button className="link-btn" onClick={() => mark('customerSupplied', m, undefined)}>put it back</button></span>}
                    {m.noCost && <span className="note">No cost: {m.noCost} · <button className="link-btn" onClick={() => mark('noCostLines', m, undefined)}>put it back</button></span>}
                    {!m.excluded && !m.customer && !m.noCost && <span className="note"><button className="link-btn" onClick={() => exclude(m, 'Left out of this quote on purpose')}>leave out</button> · <button className="link-btn" onClick={() => mark('customerSupplied', m, 'Supplied by the customer')}>customer supplies</button> · <button className="link-btn" onClick={() => { const why = window.prompt('Why does it cost nothing?'); if (why?.trim()) mark('noCostLines', m, why.trim()); }}>no cost…</button></span>}{m.estimated != null && <span className="note">estimate {money(m.estimated)} · <button className="link-btn" onClick={() => setOverride('costOverrides', m, undefined)}>use it</button></span>}</td>
                  <td className="muted">{groupLabel[m.group]}</td><td className="muted">{m.detail}</td>
                  <td className="num"><EditNum value={m.cost} digits={0} prefix="$" label={`Cost of ${m.label}`} onSave={(v) => setOverride('costOverrides', m, v)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

/* ---------- Right: what goes on the agreement ---------- */

export function QuoteSummary() {
  const { project, q, set, result: r } = useQuote();
  const [copied, setCopied] = useState('');
  // What the customer signs for: the base price in sections, and each option on its own
  const rounded = proposalLines(project);
  const options = useMemo(() => optionPrices(project), [project]);
  const baseTotal = rounded.reduce((t, l) => t + l.price, 0);
  // Every item an option: the client picks, and the total is what they pick
  const pick = options.length > 0 && baseTotal <= 0;
  const scopeAll = scopeItems(project, true);
  const scope = scopeAll.filter((x) => x.text.trim()).map((x) => x.text);
  const text = [
    ...scope,
    '',
    ...rounded.map((l) => `${l.label}: ${money(l.price)}`),
    `Total Project Investment: ${money(baseTotal)}`,
    ...options.map((o) => `Option, ${o.label}: add ${money(o.price)}`),
  ].join('\n');
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied('Copied.'), () => setCopied('Couldn’t reach the clipboard.'));
  return (
    <aside className="panel">
      <div className="panel-body">
        <Section title="Purchase agreement" aside={<ExcelButton />}>
          <table className="totals">
            <tbody>
              {rounded.map((l) => {
                const changed = q.lineLabels?.[l.key] != null || q.linePrices?.[l.key] != null;
                return (
                  <tr key={l.key} className={q.linePrices?.[l.key] != null ? 'overridden' : ''}>
                    <td>
                      <EditText value={l.label} label={`Wording for ${l.label}`} onSave={(v) => set({ lineLabels: keyed(q.lineLabels, l.key, v.trim() || undefined) })} />
                      {changed && <button className="icon-btn reset" title="Back to the calculated wording and price" aria-label={`Reset ${l.label}`} onClick={() => set({ lineLabels: keyed(q.lineLabels, l.key, undefined), linePrices: keyed(q.linePrices, l.key, undefined), lineBase: keyed(q.lineBase, l.key, undefined) })}>↺</button>}
                      {(() => {
                        // Your price, and what design changes since have added or taken away
                        const v = q.linePrices?.[l.key], was = q.lineBase?.[l.key];
                        const moved = v != null && was != null ? l.price - v : 0;
                        return v != null && Math.abs(moved) >= 1 ? <div className="hint">{money(v)} as you set it, {moved > 0 ? '+' : '−'}{money(Math.abs(moved))} for design changes since</div> : null;
                      })()}
                    </td>
                    <td className="num"><EditNum value={l.price} digits={0} prefix="$" label={`Price for ${l.label}`} onSave={(v) => set({ linePrices: keyed(q.linePrices, l.key, v), lineBase: keyed(q.lineBase, l.key, calculatedLines(project)[l.key]) })} /></td>
                  </tr>
                );
              })}
              {!pick && <tr className="sum"><td>Total Project Investment{options.length ? ' (before options)' : ''}</td><td className="num">{money(baseTotal)}</td></tr>}
              {pick && <tr className="sum"><td colSpan={2}>The client picks from these items; the total is what they pick</td></tr>}
              {options.map((o) => <tr key={o.id}><td>{pick ? o.label : `Option: ${o.label}`}</td><td className="num">{pick ? '' : '+'}{money(o.price)}</td></tr>)}
            </tbody>
          </table>
          <div className="grid2" style={{ marginTop: 10 }}>
            <Num id="q-adj" label="Your adjustment" suffix="$" value={q.adjustment} onChange={(v) => set({ adjustment: v })} />
            <Num id="q-round" label="Round to" suffix="$" value={q.roundTo} onChange={(v) => set({ roundTo: v })} />
          </div>
          {jobRooms(project).length > 1 && (
            <label className="chk-row"><input type="checkbox" checked={!!q.linesByRoom} onChange={(e) => set({ linesByRoom: e.target.checked || undefined })} /> One line per room ({jobRooms(project).map((r) => r.name).join(', ')})</label>
          )}
          <p className="hint">Click any line’s wording or price to set your own; ↺ puts it back. A price you set stands in for that line’s hours and materials, and changes only that line and the total: the other lines stay as they are. Your adjustment and rounding apply to the calculated prices.</p>
          <p className="hint">
            {pick ? `Every item ${money(r.total)}. Each item's price includes its share of the painting, so it stands on its own. ` : options.length ? `With every option ${money(r.total)}. ` : ''}Calculated {money(r.calculated)}
            {r.workloadAmount ? `, workload ${r.workloadAmount > 0 ? '+' : '−'}${money(Math.abs(r.workloadAmount))}` : ''}
            {q.adjustment ? `, your adjustment ${q.adjustment > 0 ? '+' : '−'}${money(Math.abs(q.adjustment))}` : ''}.
          </p>
        </Section>

        <ScheduleSection />

        <BallparkSection />

        <FurnitureCalcNote />
        <TopFaceNote />
        <FurnitureSection />

        <InteriorSection />

        <Section title="Additional work" aside={<button className="mini" onClick={() => set({ extras: [...q.extras, newExtra()] })}>Add</button>}>
          {!q.extras.some((e) => !isInterior(e)) && <p className="hint">Demo, hardware installs, anything else priced by hours or a flat amount.</p>}
          {q.extras.filter((e) => !isInterior(e)).map((e) => (
            <div key={e.id} className="stock-row">
              <div className="sr-head">
                <input id={`ex-l-${e.id}`} aria-label="Description" value={e.label} onChange={(ev) => set({ extras: q.extras.map((x) => (x.id === e.id ? { ...x, label: ev.target.value } : x)) })} />
                <button className="icon-btn" aria-label="Remove" onClick={() => set({ extras: q.extras.filter((x) => x.id !== e.id) })}>×</button>
              </div>
              <div className="grid2">
                <Num id={`ex-h-${e.id}`} label="Hours" value={e.hours} onChange={(v) => set({ extras: q.extras.map((x) => (x.id === e.id ? { ...x, hours: v } : x)) })} />
                <Num id={`ex-a-${e.id}`} label="Materials or flat" suffix="$" value={e.amount} onChange={(v) => set({ extras: q.extras.map((x) => (x.id === e.id ? { ...x, amount: v } : x)) })} />
              </div>
              <Field label="Offered as an option (blank = included)" htmlFor={`ex-o-${e.id}`}>
                <input id={`ex-o-${e.id}`} list="option-names-q" value={e.option ?? ''} placeholder="Included in the base price" onChange={(ev) => set({ extras: q.extras.map((x) => (x.id === e.id ? { ...x, option: ev.target.value || undefined } : x)) })} />
              </Field>
            </div>
          ))}
        </Section>

        <datalist id="option-names-q">{optionNames(useStore.getState().project).map((n) => <option key={n} value={n} />)}</datalist>
        <QuoteRendering />

        <Section title="Scope of work" aside={<button className="mini" onClick={() => set({ scopeExtra: [...(q.scopeExtra ?? []), 'New line'] })}>Add a line</button>}>
          <ul className="assembly scope-edit">
            {scopeAll.map((x) => (
              <li key={x.key} className={x.text.trim() ? '' : 'muted'}>
                <EditText multiline value={x.text.trim() ? x.text : '(left off)'} label="Scope line" onSave={(v) => {
                  if (x.custom) { const i = Number(x.key.split(':')[1]); set({ scopeExtra: (q.scopeExtra ?? []).map((t, j) => (j === i ? v : t)) }); }
                  else set({ scopeText: keyed(q.scopeText, x.key, v === x.auto ? undefined : v) });
                }} />
                {x.custom
                  ? <button className="icon-btn" aria-label="Remove line" title="Remove" onClick={() => { const i = Number(x.key.split(':')[1]); set({ scopeExtra: (q.scopeExtra ?? []).filter((_, j) => j !== i) }); }}>×</button>
                  : <>
                    {x.auto != null && <button className="icon-btn reset" title="Back to Cabinet Studio’s wording" aria-label="Reset line" onClick={() => set({ scopeText: keyed(q.scopeText, x.key, undefined) })}>↺</button>}
                    {x.text.trim() && <button className="icon-btn" title="Leave this line off" aria-label="Leave off" onClick={() => set({ scopeText: keyed(q.scopeText, x.key, '') })}>×</button>}
                  </>}
              </li>
            ))}
          </ul>
          <p className="hint">Click a line to reword it; your wording goes on the agreement and the proposal. Lines you add go under “Also included.”</p>
          <div className="order-actions" style={{ marginTop: 10 }}>
            <button onClick={copy}>Copy scope and prices</button>
            {copied && <span className="ok">{copied}</span>}
          </div>
        </Section>
      </div>
    </aside>
  );
}

/* ---------- Shop supplies ---------- */

function SuppliesEditor() {
  const { project, q, set } = useQuote();
  const lines = useMemo(() => supplyLines(project, q.supplies), [project, q.supplies]);
  const total = lines.reduce((t, l) => t + l.cost, 0);
  const put = (id: string, patch: Partial<SupplyItem>) => set({ supplies: q.supplies.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <Section title="Shop supplies" aside={<span className="muted">{money(total)}</span>}>
      <details className="supplies">
        <summary>Screws, glue, banding, abrasives, install sundries ({lines.filter((l) => l.qty > 0).length} used on this job)</summary>
        <p className="hint">Each item is counted from the design: face frame joints, hinges, drawers, feet of shelf banding. The starting prices are typical retail; change them to what you pay.</p>
        {lines.map(({ item, count, qty, cost }) => (
          <div key={item.id} className={`supply ${qty ? '' : 'unused'}`}>
            <div className="supply-head">
              <input aria-label="Item" value={item.label} onChange={(e) => put(item.id, { label: e.target.value })} />
              <span className="num">{qty ? `$${cost.toFixed(2)}` : '—'}</span>
              <button className="mini" title="Remove" onClick={() => set({ supplies: q.supplies.filter((x) => x.id !== item.id) })}>×</button>
            </div>
            <div className="supply-row">
              <input aria-label="Quantity" inputMode="decimal" value={item.qtyPer} onChange={(e) => put(item.id, { qtyPer: parseFloat(e.target.value) || 0 })} />
              <input aria-label="Unit" className="unit" value={item.unit} onChange={(e) => put(item.id, { unit: e.target.value })} />
              <select aria-label="Counted" value={item.driver} onChange={(e) => put(item.id, { driver: e.target.value as SupplyDriver })}>
                {(Object.keys(driverLabel) as SupplyDriver[]).map((d) => <option key={d} value={d}>{driverLabel[d]}</option>)}
              </select>
            </div>
            <div className="supply-row">
              <span>at $</span>
              <input aria-label="Cost per unit" inputMode="decimal" value={item.unitCost} onChange={(e) => put(item.id, { unitCost: parseFloat(e.target.value) || 0 })} />
              <span className="muted">each · {count} × {item.qtyPer} = {+qty.toFixed(1)} {item.unit}</span>
            </div>
          </div>
        ))}
        <div className="order-actions">
          <button className="mini" onClick={() => set({ supplies: [...q.supplies, newSupply()] })}>Add item</button>
          <button className="mini" onClick={() => set({ supplies: defaultSupplies })}>Reset to starting list</button>
        </div>
      </details>
    </Section>
  );
}

/** A charge for each finish past the first: an accent color, or a stained island on a painted job. */
function ExtraColors() {
  const { project, q, set } = useQuote();
  const extra = extraFinishes(project);
  const each = q.paintPerExtraColor ?? 250;
  return (
    <div style={{ marginTop: 8 }}>
      <div className="grid2">
        <Num id="q-pxc" label="Each extra color or finish" suffix="$" value={each} onChange={(v) => set({ paintPerExtraColor: v })} />
        <Num id="q-sf" label="Color samples included" value={q.samplesFree ?? 2} onChange={(v) => set({ samplesFree: Math.max(0, Math.round(v)) })} />
        <Num id="q-sp" label="Each additional sample" suffix="$" value={q.samplePrice ?? 15} onChange={(v) => set({ samplePrice: v })} />
      </div>
      <p className="hint">The proposal says how many color samples are included and what more cost. Order them from Samplize (trade program: 10+ samples ship free overnight; 10–25% off).</p>
      <p className="hint">{extra.length ? `${extra.length} on this job (${extra.join(', ')}): ${money(extra.length * each)} added to the painting line.` : 'One finish on this job. An accent color on some cabinets, or a stained island with painted cabinets, adds this to the painting line for each extra finish.'}</p>
    </div>
  );
}

/** The Finishing section the customer reads: Cabinet Studio's wording for the job, or yours. */
function FinishingText() {
  const { project, q, set } = useQuote();
  const auto = defaultFinishing(project).join('\n');
  const mine = q.finishingText;
  return (
    <Field label="What the proposal says about finishing (one point per line)" htmlFor="q-finishing">
      <textarea id="q-finishing" rows={4} value={mine ?? auto} onChange={(e) => set({ finishingText: e.target.value === auto ? undefined : e.target.value })} />
      <p className="hint">{mine != null ? <>Your wording. <button className="link-btn" onClick={() => set({ finishingText: undefined })}>Back to Cabinet Studio’s</button> (it follows the finish and when it’s done).</> : 'Follows the job’s finish and when it’s done; edit it to match how you work. Each cabinet’s line also says painted, stained and clear coated, or clear coated.'}</p>
    </Field>
  );
}

/** The payment schedule on the agreement: payments as a share or a set amount, the final one takes the rest. */
function ScheduleSection() {
  const { project, q, set, result: r } = useQuote();
  const steps = paymentsOf(project);
  const lines = paymentSchedule(project, quoteTotals(project).total);
  const put = (next: PaymentStep[]) => set({ payments: next });
  const upd = (i: number, patch: Partial<PaymentStep>) => put(steps.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  void r;
  return (
    <Section title="Payment schedule" aside={<button className="mini" onClick={() => put([...steps, { id: `pay${Date.now().toString(36)}`, label: 'Progress payment due at cabinet installation', pct: 0.4 }])}>Add a payment</button>}>
      <label className="check-inline" style={{ marginTop: 0 }}><input type="checkbox" checked={!!q.autoSchedule && !q.payments?.length} onChange={(e) => set({ autoSchedule: e.target.checked || undefined, ...(e.target.checked ? { payments: undefined } : {}) })} /> Automatic: follows what’s built</label>
      {isAuto(project) ? (
        <>
          <div className="sched-edit">{lines.map((l, i) => <div className="sched-row" key={i}><div className="sched-amt"><span>{l.label}</span><span className="muted">{Math.round(l.pct * 100)}%</span><b className="num">{money(l.amount)}</b></div></div>)}</div>
          <p className="hint">Built-ins: 30% deposit; painted on site and over $10,000, 50% at installation and 20% on completion after painting; painted on site and smaller, the balance on completion; prefinished, the balance at installation. Furniture: 50% deposit, the balance on delivery. With both, the deposit covers both and each follows its own. Untick to set the payments yourself.</p>
        </>
      ) : <>
      {/* Each payment on two lines (what it's called; how it's figured and what it comes to), so nothing crowds in a narrow panel */}
      <div className="sched-edit">
        {steps.map((st, i) => (
          <div className="sched-row" key={st.id}>
            <div className="sched-top">
              <input aria-label="Payment" value={st.label} onChange={(e) => upd(i, { label: e.target.value })} />
              {steps.length > 1 || i > 0 ? <button className="icon-btn" aria-label={`Remove ${st.label}`} onClick={() => put(steps.filter((_, k) => k !== i))}>×</button> : null}
            </div>
            <div className="sched-amt">
              <select aria-label="How it's figured" value={st.amount != null ? 'amt' : 'pct'} onChange={(e) => upd(i, e.target.value === 'amt' ? { amount: lines[i].amount, pct: undefined } : { pct: lines[i].pct, amount: undefined })}>
                <option value="pct">Percent</option><option value="amt">Set amount</option>
              </select>
              <span className="sched-val">
                {st.amount != null && <span className="muted">$</span>}
                <input aria-label={st.amount != null ? 'Amount' : 'Percent'} inputMode="decimal" value={st.amount != null ? st.amount : +((st.pct ?? 0) * 100).toFixed(2)}
                  onChange={(e) => { const v = parseFloat(e.target.value) || 0; upd(i, st.amount != null ? { amount: v } : { pct: v / 100 }); }} />
                {st.amount == null && <span className="muted">%</span>}
              </span>
              <b className="num">{money(lines[i].amount)}</b>
            </div>
          </div>
        ))}
        <div className="sched-row sum">
          <div className="sched-top"><input aria-label="Final payment" value={q.finalPaymentLabel ?? defaultFinalLabel} onChange={(e) => set({ finalPaymentLabel: e.target.value })} /></div>
          <div className="sched-amt"><span className="muted">The rest</span><span /><b className="num">{money(lines[lines.length - 1].amount)}</b></div>
        </div>
      </div>
      </>}
      <div className="sched-row">
        <div className="sched-top"><label className="check-inline" style={{ marginTop: 0 }}><input type="checkbox" checked={checkDiscountOf(project) > 0} onChange={(e) => set({ checkDiscount: e.target.checked ? undefined : 0 })} /> Card price with a discount for paying by check or bank transfer</label></div>
        <div className="sched-amt">
          <span className="sched-val" hidden={!checkDiscountOf(project)}><input id="q-cdisc" aria-label="Check / bank transfer discount" inputMode="decimal" value={+(checkDiscountOf(project) * 100).toFixed(2)} onChange={(e) => { const v = parseFloat(e.target.value); set({ checkDiscount: Number.isFinite(v) ? Math.max(0, Math.min(10, v)) / 100 : 0 }); }} /><span className="muted">%</span></span>
          <span />
          <b className="num">{checkDiscountOf(project) ? `card ${money(cardOf(quoteTotals(project).total, checkDiscountOf(project)))}` : 'off'}</b>
        </div>
      </div>
      {!checkDiscountOf(project) && (
        <div className="sched-row">
          <div className="sched-top">
            <span className="muted">Ways to pay, listed under the schedule:</span>{' '}
            {(['check', 'bank'] as PayWay[]).map((w) => (
              <label key={w} className="check-inline" style={{ marginTop: 0, marginRight: 12 }}>
                <input type="checkbox" checked={payWaysOf(project).includes(w)} onChange={(e) => {
                  const now = payWaysOf(project).filter((x) => x !== w);
                  set({ payWays: (['check', 'bank'] as PayWay[]).filter((x) => (x === w ? e.target.checked : now.includes(x))) });
                }} /> {payWayLabel[w]}
              </label>
            ))}
          </div>
        </div>
      )}
      {checkDiscountOf(project) > 0 && <p className="hint">Your quote above is the check / bank transfer price. The proposal lists the card price ({money(cardOf(quoteTotals(project).total, checkDiscountOf(project)))}), and paying by check or bank transfer takes {+(checkDiscountOf(project) * 100).toFixed(1)}% off it, back to your price. The client picks how they’ll pay when signing; the invoices follow. Untick it to list one price with no card price or discount, for this job only; you then pick the ways to pay the proposal lists (check, bank transfer).</p>}
      <p className="hint">The first payment is the deposit: it’s what the client portal asks for at signing and what the deposit invoice charges. {q.payments ? <button className="link-btn" onClick={() => set({ payments: undefined, finalPaymentLabel: undefined })}>Back to 30% / balance</button> : null}</p>
    </Section>
  );
}

/** The job's pricing as an Excel workbook with live formulas, for fine-tuning and job costing. */
function ExcelButton() {
  const project = useStore((s) => s.project);
  const [msg, setMsg] = useState('');
  const save = async () => {
    setMsg('');
    const data = new Blob([pricingXlsx(project)], { type: XLSX_TYPE });
    const filename = pricingFileName(project);
    try {
      const downloads = await capability<Downloads>('downloads');
      if (downloads) await downloads.save({ filename, data });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'declined' && code !== 'cancelled') setMsg('Couldn’t save it');
    }
  };
  return <button className="mini" title="Download this job’s pricing as an Excel workbook: hours, materials, rates and the ballpark, with live formulas" onClick={save}>{msg || 'Excel'}</button>;
}

/** The meeting calculator's ballpark for this design, beside the calculated quote. */
function BallparkSection() {
  const { project, q, set, result: r } = useQuote();
  const bp = useMemo(() => ballpark(project), [project]);
  // Like for like: the card covers cabinetry (and its painting), not ceilings, mantels, trim, furniture or extras
  const cmp = useMemo(() => comparableQuote(project), [project]);
  const rc = rateCardOf(project);
  if (!bp.lines.length) return null;
  const typical = bp.total[1];
  const comparable = cmp.amount;
  const left = [...new Set(r.groups.filter((g) => g.group !== 'cabinets').map((g) => groupLabel[g.group].toLowerCase())), ...(q.extras.length ? ['additional work'] : []), ...(project.cabinets.some((c) => !categoryOf(c)) ? ['pilasters, mantels & shelves'] : [])];
  const diff = typical ? (comparable - typical) / typical : 0;
  const where = comparable < bp.total[0] ? 'below the low end' : comparable > bp.total[2] ? 'above the high end' : comparable < bp.low ? 'under the quoted range' : comparable > bp.high ? 'over the quoted range' : 'inside the range';
  const putRate = (table: 'painted' | 'unfinished' | 'features', key: string, i: number, v: number) => {
    const t = { ...rc[table] } as Record<string, Band>;
    t[key] = t[key].map((x, j) => (j === i ? v : x)) as Band;
    set({ rateCard: { ...q.rateCard, [table]: t } });
  };
  return (
    <Section title="Ballpark check">
      <p className="ballpark-range"><b>{money(bp.low)} – {money(bp.high)}</b> <span className="muted">from the meeting calculator ({bp.painted ? 'painted' : 'unfinished'}, typical {money(typical)})</span></p>
      <p className={where === 'inside the range' ? 'hint' : 'warn'}>This quote's cabinetry{bp.painted ? (cmp.paintEstimated ? ' and painting (estimated from size — no painter number yet)' : ' and painting') : ''}, {money(comparable)}, is {where}: {diff >= 0 ? '+' : '−'}{Math.abs(Math.round(diff * 100))}% against typical.{left.length ? ` Left out of both: ${left.join(', ')} (the card doesn't price them).` : ''}</p>
      <details className="overrides">
        <summary>How the ballpark adds up</summary>
        <table className="totals">
          <tbody>
            {bp.lines.map((l) => <tr key={l.label}><td>{l.label}: {l.unit === 'LF' ? l.qty.toFixed(1) : l.qty} {l.unit} × {money(l.rate[1])}</td><td className="num">{money(l.amount[1])}</td></tr>)}
            <tr className="sum"><td>Typical (low {money(bp.total[0])}, high {money(bp.total[2])})</td><td className="num">{money(typical)}</td></tr>
          </tbody>
        </table>
      </details>
      <details className="overrides">
        <summary>Rate card</summary>
        <p className="hint">$ per lineal foot, low / typical / high. Starts from your v5 spreadsheet; change it as job costs come in.</p>
        {(['painted', 'unfinished'] as const).map((t) => (
          <table key={t} className="totals rate-card">
            <thead><tr><th>{t === 'painted' ? 'Painted' : 'Unfinished'}</th><th className="num">Low</th><th className="num">Typical</th><th className="num">High</th></tr></thead>
            <tbody>{(Object.keys(categoryLabel) as BallparkCategory[]).map((k) => <tr key={k}><td>{categoryLabel[k]}</td>{rc[t][k].map((v, i) => <td key={i} className="num"><EditNum value={v} digits={0} prefix="$" label={`${categoryLabel[k]} ${['low', 'typical', 'high'][i]}`} onSave={(n) => putRate(t, k, i, n)} /></td>)}</tr>)}</tbody>
          </table>
        ))}
        <table className="totals rate-card">
          <thead><tr><th>Adders</th><th className="num">Low</th><th className="num">Typical</th><th className="num">High</th></tr></thead>
          <tbody>{(Object.keys(featureLabel) as BallparkFeature[]).map((k) => <tr key={k}><td>{featureLabel[k]}</td>{rc.features[k].map((v, i) => <td key={i} className="num"><EditNum value={v} digits={0} prefix="$" label={`${featureLabel[k]} ${['low', 'typical', 'high'][i]}`} onSave={(n) => putRate('features', k, i, n)} /></td>)}</tr>)}</tbody>
        </table>
        {q.rateCard && <button className="mini" onClick={() => set({ rateCard: undefined })}>Back to the v5 rate card</button>}
      </details>
    </Section>
  );
}

/** How much of a kind of interior work the room's own plan shows: its walls, door sides and windows. */
function fromRoom(p: ReturnType<typeof useStore.getState>['project'], from: string | undefined): { qty: number; text: string } | null {
  const ops = p.openings ?? [];
  if (from === 'perimeter') { const lf = Math.round(((2 * (p.room.width + p.room.depth)) / 12) * 10) / 10; return { qty: lf, text: `${lf} LF around the room` }; }
  if (from === 'doorSides') { const n = ops.filter((o) => o.kind === 'door' || o.kind === 'cased').length; return n ? { qty: n * 2, text: `${n * 2} sides (${n} opening${n === 1 ? '' : 's'}, both sides)` } : null; }
  if (from === 'windows') { const n = ops.filter((o) => o.kind === 'window').length; return n ? { qty: n, text: `${n} window${n === 1 ? '' : 's'}` } : null; }
  if (from === 'doors') { const n = ops.filter((o) => o.kind === 'door').length; return n ? { qty: n, text: `${n} door${n === 1 ? '' : 's'}` } : null; }
  return null;
}

/**
 * Interior work beyond the cabinetry (crown, base, casing, wainscoting, doors), priced by the foot,
 * the opening or the door at your rates, and listed under its own heading on the proposal.
 */
function InteriorSection() {
  const { project, q, set, result } = useQuote();
  const items = q.extras.filter(isInterior);
  const put = (id: string, patch: Partial<QuoteExtra>) => set({ extras: q.extras.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const add = (key: string) => key && set({ extras: [...q.extras, newInterior(key, q)] });
  const adj = 1 + q.workloadAdj[q.workload];
  const per = (u: InteriorUnit | undefined) => (u === 'LF' ? 'LF' : u === 'SF' ? 'sq ft' : u === 'lot' ? 'lot' : interiorUnits[u ?? 'ea'].replace(/s$/, ''));
  return (
    <Section title="Interior work" aside={
      <select aria-label="Add interior work" value="" onChange={(e) => add(e.target.value)}>
        <option value="">Add…</option>
        {interiorPresets.map((pr) => <option key={pr.key} value={pr.key}>{pr.label}</option>)}
      </select>}>
      {items.length === 0 && <p className="hint">Crown, baseboard, wainscoting, door and window casing, interior doors: priced by the foot, the opening or the door at your rates, and listed on the proposal under “Interior work”. Works on a job with no cabinets too. Painting isn’t included; add it as its own line if you’re doing it.</p>}
      {items.map((e) => {
        const pr = interiorPresets.find((x) => x.key === e.kind);
        const room = fromRoom(project, pr?.from);
        const mine = e.kind ? q.interiorRates?.[e.kind] : undefined;
        const rateChanged = !!pr && ((mine?.hoursPer ?? pr.hoursPer) !== e.hoursPer || (mine?.matPer ?? pr.matPer) !== e.matPer);
        const price = (result.extras.find((x) => x.id === e.id)?.price ?? 0) * adj;
        return (
          <div key={e.id} className="stock-row">
            <div className="sr-head">
              <input id={`in-l-${e.id}`} aria-label="Description" value={e.label} onChange={(ev) => put(e.id, { label: ev.target.value })} />
              <button className="icon-btn" aria-label="Remove" onClick={() => set({ extras: q.extras.filter((x) => x.id !== e.id) })}>×</button>
            </div>
            <div className="grid3">
              <Num id={`in-q-${e.id}`} label="Quantity" value={e.qty ?? 0} step="0.5" onChange={(v) => put(e.id, { qty: v })} />
              <Field label="Unit" htmlFor={`in-u-${e.id}`}>
                <select id={`in-u-${e.id}`} value={e.unit ?? 'ea'} onChange={(ev) => put(e.id, { unit: ev.target.value as InteriorUnit })}>
                  {(Object.keys(interiorUnits) as InteriorUnit[]).map((u) => <option key={u} value={u}>{interiorUnits[u]}</option>)}
                </select>
              </Field>
              <Field label="Price" htmlFor={`in-p-${e.id}`}><output id={`in-p-${e.id}`} className="in-price">{money(price)}</output></Field>
            </div>
            {room && Math.abs((e.qty ?? 0) - room.qty) > 0.01 && <p className="hint">From the room’s plan: {room.text}. <button className="link-btn" onClick={() => put(e.id, { qty: room.qty })}>Use it</button></p>}
            <div className="grid3">
              <Num id={`in-h-${e.id}`} label={`Hours per ${per(e.unit)}`} step="0.05" value={e.hoursPer ?? 0} onChange={(v) => put(e.id, { hoursPer: v })} />
              <Num id={`in-m-${e.id}`} label={`Materials per ${per(e.unit)}`} suffix="$" value={e.matPer ?? 0} onChange={(v) => put(e.id, { matPer: v })} />
              <Num id={`in-a-${e.id}`} label="Plus a flat amount" suffix="$" value={e.amount} onChange={(v) => put(e.id, { amount: v })} />
            </div>
            {rateChanged && <p className="hint">Not your usual rate for {pr!.label.toLowerCase()}. <button className="link-btn" onClick={() => set({ interiorRates: { ...q.interiorRates, [pr!.key]: { hoursPer: e.hoursPer ?? 0, matPer: e.matPer ?? 0 } } })}>Make these my rates</button></p>}
            {(e.kind === 'doorPrehung' || e.kind === 'doorSlab') && !e.matPer && <p className="hint">Supplying the door? Put its cost in Materials per door.</p>}
            <Field label="On the proposal" htmlFor={`in-s-${e.id}`}>
              <textarea id={`in-s-${e.id}`} rows={2} value={e.scope ?? ''} placeholder={pr?.scope || 'What the customer reads for this line'} onChange={(ev) => put(e.id, { scope: ev.target.value || undefined })} />
            </Field>
            <Field label="Offered as an option (blank = included)" htmlFor={`in-o-${e.id}`}>
              <input id={`in-o-${e.id}`} list="option-names-q" value={e.option ?? ''} placeholder="Included in the base price" onChange={(ev) => put(e.id, { option: ev.target.value || undefined })} />
            </Field>
          </div>
        );
      })}
      {items.length > 0 && <p className="hint">Hours and materials are priced like the cabinets ({q.method === 'multiplier' ? `cost × ${q.multiplier}` : `$${q.billRate}/hr plus ${Math.round(q.materialMarkup * 100)}% on materials`}). The starting rates are rough finish-carpentry numbers: set yours once and “Make these my rates” keeps them for every job.</p>}
    </Section>
  );
}

/** Work over 10': install from staging, the staging itself, and the floor protection under it. */
function HeightSection() {
  const { project, q, set } = useQuote();
  const h = heightOf(q);
  const w = useMemo(() => highWork(project, q), [project, q]);
  const shopH = useShop((s) => s.height);
  // Prices and hours are the shop's, for every job; leaving it off (or on, for a job already sent) is this job's own
  const put = (patch: Partial<HeightSettings>) => {
    const { off, on, ...vals } = patch;
    if (Object.keys(vals).length) {
      void saveHeight({ ...shopH, ...vals });
      // A job saved with its own numbers before they were shop-wide gives them up, so the shop's show
      if (q.height && Object.keys(vals).some((k) => k in q.height!)) { const own = { ...q.height }; for (const k of Object.keys(vals)) delete (own as Record<string, unknown>)[k]; set({ height: own }); }
    }
    if ('off' in patch || 'on' in patch) set({ height: { ...q.height, ...(('off' in patch) ? { off } : {}), ...(('on' in patch) ? { on } : {}) } });
  };
  const ft = (v: number) => `${Math.floor(v / 12)}'${Math.round(v % 12) ? `-${Math.round(v % 12)}"` : ''}`;
  if (!w.cabs.length) return (
    <Section title="Work at height">
      <p className="hint">Nothing on this job goes above {ft(h.above)}. Anything that does gets extra install time, staging and floor protection here.</p>
    </Section>
  );
  return (
    <Section title={`Work at height (over ${ft(h.above)})`}>
      <p className="hint">{w.cabs.map((c) => c.name).join(', ')} top out above {ft(h.above)}: {ft(w.run)} of wall from staging{w.moves ? `, moved ${w.moves} time${w.moves === 1 ? '' : 's'}` : ''}; {w.sqft} sq ft of floor protection ({w.sheets} sheet{w.sheets === 1 ? '' : 's'} of Masonite).</p>
      {!w.applies && <p className="warn">{h.off ? 'Left off this quote.' : 'This quote already went out, so it’s left as it was.'} <button className="link-btn" onClick={() => put(h.off ? { off: undefined } : { on: true })}>Add it to this quote</button></p>}
      <div className="grid2">
        <Num id="h-above" label="Over this height" suffix="in" value={h.above} onChange={(v) => put({ above: v })} />
        <Num id="h-extra" label="Install takes longer by" suffix="%" value={Math.round(h.extra * 100)} onChange={(v) => put({ extra: v / 100 })} />
        <Num id="h-setup" label="Staging: bring, set up, take down" suffix="hrs" step="0.25" value={h.setupHours} onChange={(v) => put({ setupHours: v })} />
        <Num id="h-move" label="Each move along the run" suffix="hrs" step="0.25" value={h.moveHours} onChange={(v) => put({ moveHours: v })} />
        <Num id="h-run" label="Wall one setup covers" suffix="in" value={h.stagingRun} onChange={(v) => put({ stagingRun: v })} />
        <Num id="h-out" label="Protection past the fronts" suffix="in" value={h.protectOut} onChange={(v) => put({ protectOut: v })} />
        <Num id="h-ph" label="Lay & clean up protection, per sq ft" suffix="hrs" step="0.005" value={h.protectHoursPerSqFt} onChange={(v) => put({ protectHoursPerSqFt: v })} />
        <Num id="h-roll" label="Padded roll, per sq ft" suffix="$" step="0.01" value={h.protectPerSqFt} onChange={(v) => put({ protectPerSqFt: v })} />
        <Num id="h-mas" label="Masonite, per 4×8 sheet" suffix="$" value={h.masonite} onChange={(v) => put({ masonite: v })} />
        <Num id="h-chg" label="Toward the staging, per job" suffix="$" value={h.stagingCharge} onChange={(v) => put({ stagingCharge: v })} />
      </div>
      <p className="hint">These prices and hours are the shop's: set them once and every job uses them. Priced like the rest of the job. The painter works from the same staging, so the painting estimate for the high work goes up by the same share. The hours are starting points: change them here, or click any line in the breakdown to set your own.</p>
      {w.applies && <div className="order-actions"><button className="mini" onClick={() => put({ off: true, on: undefined })}>Leave it off this quote</button></div>}
    </Section>
  );
}

/** The electrician: their price and your markup, a line of its own on the agreement. */
function ElectricianSection() {
  const { project, q, set, result } = useQuote();
  const lit = useMemo(() => lightingParts(project), [project]);
  const has = (q.electrician ?? 0) > 0;
  return (
    <Section title="Electrician">
      <div className="grid2">
        <Num id="q-elec" label="Electrician’s price" suffix="$" value={q.electrician ?? 0} onChange={(v) => set({ electrician: v || undefined })} />
        <Num id="q-elec-mu" label="Markup" suffix="%" value={Math.round((q.electricianMarkup ?? 0) * 100)} onChange={(v) => set({ electricianMarkup: v ? v / 100 : undefined })} />
      </div>
      {has ? (
        <>
          <p className="hint">On the agreement as “{electricianLabel(q)}”: <strong>{money(result.electrician)}</strong>{q.electricianMarkup ? ` (${money(q.electrician ?? 0)} plus your ${Math.round(q.electricianMarkup * 100)}%)` : ' (no markup set)'}. Click the line or its price on the right to change either. Passed through like the painter’s: no workload adjustment.</p>
          <Field label="On the proposal" htmlFor="q-elec-scope">
            <textarea id="q-elec-scope" rows={2} value={q.electricianScope ?? ''} placeholder={electricianScopeOf({ ...q, electricianScope: undefined })} onChange={(e) => set({ electricianScope: e.target.value || undefined })} />
          </Field>
        </>
      ) : (
        <p className="hint">{lit.drivers.length ? `This job’s lighting needs ${lit.drivers.length === 1 ? 'an outlet' : `${lit.drivers.length} outlets`} for its driver${lit.drivers.length === 1 ? '' : 's'}${lightingJobControl(project) === 'wall' ? ' and a wall dimmer' : ''}. ` : ''}Leave at $0 when the customer hires their own electrician (the proposal says so). Enter your electrician’s price to include them: it goes on the agreement with your markup, and the proposal says “our electrician”.</p>
      )}
    </Section>
  );
}
const lightingJobControl = (p: import('../model/types').Project) => lightingJobOf(p).control;

/**
 * A job priced before exact furniture components keeps that calculation (CS-611): said here, with the one
 * control that moves it to exact components. The agreement already signed doesn't change; a new price
 * goes to the client as a revised proposal or a change order.
 */
function FurnitureCalcNote() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const earlier = [furnitureCalcFor(project) === 1 && (project.cases?.length || project.beds?.length) ? 'each kind of drawer front, door, divider and shelf at the largest one’s size' : '', calcOf(project, 'caseFinish') === 1 && project.cases?.length ? 'the case pieces’ earlier finish area' : ''].filter(Boolean);
  if (!earlier.length) return null;
  return (
    <p className="warn">
      This job’s furniture was priced with the earlier calculation ({earlier.join('; ')}), so it’s kept and its price doesn’t change.{' '}
      <button className="link-btn" onClick={() => commit((p) => toCurrentCalc(p, 'furniture', 'caseFinish'))}>Re-estimate the furniture with the current calculation</button>{' '}
      <span className="muted">A signed agreement isn’t changed by this: send a new price as a revised proposal or a change order.</span>
    </p>
  );
}

/**
 * A job drawn before countertops on inset fronts were measured from the face frame (CS-616) keeps its
 * tops as drawn and priced: said here, with the control that redraws them (its drawings then need the
 * client's approval again, as for any design change).
 */
function TopFaceNote() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  if (project.settings.topFace !== 'door') return null;
  const affected = jobRooms(project).some((r) => r.project.cabinets.some((c) => c.kind === 'base' && c.countertop && !c.island && eff(c, r.project.settings).doorMount === 'inset'));
  if (!affected) return null;
  return (
    <p className="warn">
      The tops on this job’s inset cabinets are drawn as they were priced: overhanging a door’s thickness more than set (the overhang counted from 3/4" in front of the face frame).{' '}
      <button className="link-btn" onClick={() => commit((p) => ({ ...p, settings: { ...p.settings, topFace: 'face' } }))}>Measure the overhang from the face frame</button>{' '}
      <span className="muted">The tops get 3/4" shallower; the drawings change, so they need the client’s approval again.</span>
    </p>
  );
}
