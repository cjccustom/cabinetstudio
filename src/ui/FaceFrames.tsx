import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { defaultFaceFrameStock, faceFrameNeeds, ffStockOf, faceFramePieces, otherSpecies, stockFor, woodNeeds, woodPieces, type FaceFrameResult, type FaceFrameStock } from '../model/faceframe';
import { fmt, fmtFeet } from '../units';
import { amLumberPulled, amSizes, boardSize } from '../model/amLumber';
import { Field, LengthInput, Section } from './fields';
import { boardsToBuy, feetOf, jobSolidStock } from '../model/solidStockUse';
import { boardSvg, clearNeeds, cutSequence, solidStockHtml } from '../model/solidStockReport';

function useFF() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const stock = ffStockOf(project);
  const set = (patch: Partial<FaceFrameStock>) => commit((p) => ({ ...p, faceFrame: { ...defaultFaceFrameStock, ...p.faceFrame, ...patch } }));
  const result = useMemo(() => faceFrameNeeds(faceFramePieces(project), stock), [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const wood = useMemo(() => woodNeeds(woodPieces(project), stock), [project]); // eslint-disable-line react-hooks/exhaustive-deps
  return { stock, set, result, wood, jobName: project.name };
}

const lf = (inches: number) => `${(inches / 12).toFixed(1)} lf`;

/** Boards to buy by length: "6 boards × 8', 2 boards × 12'". */
const boardsText = (r: { byLength: { length: number; count: number }[] }) => r.byLength.map((b) => `${b.count} board${b.count === 1 ? '' : 's'} × ${fmtFeet(b.length)}`).join(', ') || 'no boards';

export function FaceFrameInputs() {
  const { stock: s, set } = useFF();
  const sizes = amSizes(s.species.replace(/,.*$/, '')) ?? {};
  const num = (id: string, label: string, value: number, onChange: (v: number) => void, step = '1') => (
    <Field label={label} htmlFor={id}>
      <input id={id} inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(parseFloat(e.target.value) || 0)} />
    </Field>
  );
  return (
    <aside className="sidebar">
      <div className="side-body">
        <Section title="Stock you buy">
          <Field label="Species & thickness" htmlFor="ff-species"><input id="ff-species" value={s.species} onChange={(e) => set({ species: e.target.value })} /></Field>
          <div className="grid2" style={{ marginTop: 8 }}>
            <Field label="Board length" htmlFor="ff-bl"><LengthInput id="ff-bl" value={s.boardLength} min={12} onChange={(v) => set({ boardLength: v! })} /></Field>
            <Field label="Typical board width" htmlFor="ff-bw"><LengthInput id="ff-bw" value={s.boardWidth} min={1} onChange={(v) => set({ boardWidth: v! })} /></Field>
            {num('ff-nt', 'Thickness for BF (4/4 = 1)', s.nominalThickness, (v) => set({ nominalThickness: v }), '0.25')}
            {num('ff-price', '$ per board foot', s.pricePerBF, (v) => set({ pricePerBF: v }), '0.05')}
            <Field label="Board bought (exact size)" htmlFor="ff-board">
              <select id="ff-board" value={s.board ?? ''} onChange={(e) => {
                const b = e.target.value;
                if (!b) return set({ board: undefined, pricePerLF: undefined });
                const size = boardSize(b);
                set({ board: b, pricePerLF: sizes[b] ?? 0, ...(size ? { boardWidth: size.w } : {}) });
              }}>
                <option value="">Rough, by the board foot</option>
                {Object.keys(sizes).filter((b) => (boardSize(b)?.t ?? 0) >= 0.75).map((b) => <option key={b} value={b}>{b}{b === '3/4 x 5-1/2' ? ' (1x6)' : ''}: ${sizes[b].toFixed(2)}/lf</option>)}
                {s.board && !sizes[s.board] && <option value={s.board}>{s.board}</option>}
              </select>
            </Field>
            {s.board && num('ff-lf', '$ per lineal foot', s.pricePerLF ?? 0, (v) => set({ pricePerLF: v }), '0.05')}
          </div>
          {s.board && <p className="hint">Priced by the lineal foot{sizes[s.board] ? `; A&M lists ${s.board} ${s.species.replace(/,.*$/, '').toLowerCase()} at $${sizes[s.board].toFixed(2)}/lf (${amLumberPulled})` : ''}. Tops and glue-ups stay by the board foot.</p>}
          <Field label="Supplier" htmlFor="ff-sup"><input id="ff-sup" value={s.supplier} onChange={(e) => set({ supplier: e.target.value })} /></Field>
        </Section>
        <Section title="Milling allowances">
          <div className="grid2">
            <Field label="Per strip: kerf + jointing" htmlFor="ff-rip"><LengthInput id="ff-rip" value={s.ripAllowance} onChange={(v) => set({ ripAllowance: v! })} /></Field>
            <Field label="Straight-line edge per board" htmlFor="ff-edge"><LengthInput id="ff-edge" value={s.edgeCleanup} onChange={(v) => set({ edgeCleanup: v! })} /></Field>
            <Field label="Extra length per piece" htmlFor="ff-la"><LengthInput id="ff-la" value={s.lengthAllowance} onChange={(v) => set({ lengthAllowance: v! })} /></Field>
            <Field label="End trim per board end" htmlFor="ff-et"><LengthInput id="ff-et" value={s.endTrim} onChange={(v) => set({ endTrim: v! })} /></Field>
            <Field label="Crosscut kerf" htmlFor="ff-kerf"><LengthInput id="ff-kerf" value={s.kerf} onChange={(v) => set({ kerf: v! })} /></Field>
            {num('ff-waste', 'Defect waste %', Math.round(s.waste * 100), (v) => set({ waste: v / 100 }))}
          </div>
          <p className="hint">Strips are ripped {fmt(s.ripAllowance)} over and jointed to finished width. Waste covers knots, checks and color you cut around.</p>
        </Section>
      </div>
    </aside>
  );
}

export function FaceFrameBreakdown() {
  const { result, stock, wood } = useFF();
  const [open, setOpen] = useState<number | null>(null);
  if (!result.groups.length) return <main className="stage cut-stage"><div className="empty pad"><p>No face frames yet. Add cabinets in Design.</p></div></main>;
  return (
    <main className="stage cut-stage">
      <section className="mat-block">
        <header><h2>Length needed by finished width</h2><span className="muted">{stock.species}</span></header>
        <div className="table-wrap">
          <table className="ff-table">
            <thead>
              <tr>
                <th className="num">Finished width</th>
                <th className="num">Rip to</th>
                <th className="num">Pieces</th>
                <th className="num">Total length</th>
                <th className="num">With allowances</th>
                <th className="num">Longest</th>
                <th className="num">{fmtFeet(stock.boardLength)} strips</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.groups.map((g, i) => (
                <FFRow key={g.width} g={g} open={open === i} toggle={() => setOpen(open === i ? null : i)} />
              ))}
              <tr className="sum">
                <td className="num">All widths</td>
                <td />
                <td className="num">{result.groups.reduce((t, g) => t + g.count, 0)}</td>
                <td className="num">{fmtFeet(result.groups.reduce((t, g) => t + g.totalLength, 0))}<span className="note">{lf(result.groups.reduce((t, g) => t + g.totalLength, 0))}</span></td>
                <td className="num">{lf(result.groups.reduce((t, g) => t + g.cutLength, 0))}</td>
                <td />
                <td className="num">{result.groups.reduce((t, g) => t + g.strips.length, 0)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        {result.tooLong.length > 0 && (
          <p className="warn">Longer than a 16' board, the longest yards stock: {result.tooLong.map((p) => `${p.cabinet} ${p.name} ${fmt(p.length)}`).join(', ')}. Splice these, or order them specially.</p>
        )}
      </section>

      {wood.length > 0 && (
        <section className="mat-block">
          <header><h2>Tops, seats & caps</h2><span className="muted">{stock.species.replace(/,.*$/, '')}, by rough thickness</span></header>
          <div className="table-wrap">
            <table className="ff-table">
              <thead><tr><th>Piece</th><th className="num">Length</th><th className="num">Width</th><th className="num">Finished</th><th className="num">Buy</th></tr></thead>
              <tbody>
                {wood.flatMap((g) => g.pieces.map((p, i) => (
                  <tr key={`${g.quarters}-${i}`}><td>{p.label}</td><td className="num">{fmt(p.length)}</td><td className="num">{fmt(p.width)}</td><td className="num">{fmt(p.thickness)}</td><td className="num">{g.quarters}/4</td></tr>
                )))}
                {wood.map((g) => (
                  <tr key={g.quarters} className="sum"><td>{g.quarters}/4 stock</td><td /><td /><td /><td className="num">{Math.ceil(g.buyBF)} BF</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Board feet include 2" of length and 1" of width per glue-up, plus defect waste.</p>
        </section>
      )}

      <OtherSpecies />

      <CuttingPlan />
    </main>
  );
}

/**
 * The cutting plan (CS-663): every solid part on the job, board by board, over every width the supplier
 * stocks. This is what to buy and how to cut it; the quote keeps its own calculation (the tables above).
 */
function CuttingPlan() {
  const project = useStore((s) => s.project);
  const plan = useMemo(() => jobSolidStock(project), [project]);
  const boards = plan.groups.flatMap((g) => g.boards);
  const [show, setShow] = useState(false);
  if (!boards.length) return null;
  const t = plan.totals.purchase;
  const openReport = () => {
    const url = URL.createObjectURL(new Blob([solidStockHtml(plan, { title: `${project.name}: solid stock`, subtitle: 'What to buy and how to cut it' })], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return (
    <section className="mat-block">
      <header><h2>Cutting plan</h2><span className="muted">{t.boards} boards · {Math.round(t.lf)} lf · {t.bf.toFixed(1)} BF, spares included · every width stocked</span></header>
      <p className="hint" style={{ marginTop: -4 }}>What to buy and how to cut it: every solid part on the job (face frames, fillets, tops, caps, furniture) laid out board by board, choosing among all the board widths the supplier stocks. The tables above are what the quote uses; this plan doesn't change the price.</p>
      <div className="table-wrap">
        <table className="ff-table">
          <thead><tr><th>Species</th><th>Size</th><th className="num">Length</th><th className="num">Boards</th><th className="num">Lineal ft</th><th className="num">BF</th></tr></thead>
          <tbody>
            {plan.purchase.map((l, i) => <tr key={i}><td>{l.species}</td><td>{l.size}{l.kind === 'inventory' ? ' (in the shop)' : ''}</td><td className="num">{feetOf(l.l)}</td><td className="num">{l.count}</td><td className="num">{Math.round(l.lf)}</td><td className="num">{l.bf.toFixed(1)}</td></tr>)}
          </tbody>
        </table>
      </div>
      {(plan.unmakeable.length > 0 || plan.warnings.length > 0) && <ul className="hint">{[...plan.unmakeable.map((u) => `${u.label}: ${u.why}`), ...plan.warnings].map((w, i) => <li key={i}>{w}</li>)}</ul>}
      <div className="order-actions" style={{ marginTop: 8 }}>
        <button onClick={() => setShow(!show)}>{show ? 'Hide the boards' : `Show the ${boards.length} boards`}</button>
        <button onClick={openReport}>Open the full stock plan</button>
      </div>
      {show && <div className="ss-boards">{boards.map((b) => (
        <div key={b.n} className="ss-board">
          <p><strong>Board {b.n}</strong>: {b.species} {b.size}, {feetOf(b.l)} <span className="muted">{clearNeeds(b, plan.settings)}</span></p>
          {/* Our own SVG: every label in it is escaped where it's built */}
          <div className="ss-svg" dangerouslySetInnerHTML={{ __html: boardSvg(b, plan.settings) }} />
          <ol className="hint">{cutSequence(b, plan.settings).map((x, i) => <li key={i}>{x}</li>)}</ol>
        </div>
      ))}</div>}
    </section>
  );
}

/** Pilasters (or anything else) built in a different species from the face frames, each with its own price. */
function OtherSpecies() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const list = useMemo(() => otherSpecies(project).map((sp) => {
    const st = stockFor(project, sp);
    return { sp, st, r: faceFrameNeeds(faceFramePieces(project, sp), st) };
  }), [project]);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {list.map(({ sp, st, r }) => (
        <section key={sp} className="mat-block">
          <header><h2>{sp}</h2><span className="muted">{Math.ceil(r.buyBF)} BF to buy · {r.boards.length} boards</span></header>
          <div className="table-wrap">
            <table className="ff-table">
              <thead><tr><th className="num">Finished width</th><th className="num">Rip to</th><th className="num">Pieces</th><th className="num">Total length</th><th className="num">With allowances</th><th className="num">Longest</th><th className="num">{fmtFeet(st.boardLength)} strips</th><th /></tr></thead>
              <tbody>{r.groups.map((g) => <FFRow key={g.width} g={g} open={open === `${sp}${g.width}`} toggle={() => setOpen(open === `${sp}${g.width}` ? null : `${sp}${g.width}`)} />)}</tbody>
            </table>
          </div>
          <label className="field" htmlFor={`sp-${sp}`} style={{ maxWidth: 200 }}>
            <span>{sp} $ per board foot</span>
            <input id={`sp-${sp}`} inputMode="decimal" defaultValue={st.pricePerBF || ''}
              onBlur={(e) => { const v = parseFloat(e.target.value); commit((p) => ({ ...p, speciesPrices: { ...p.speciesPrices, [sp]: Number.isFinite(v) ? v : 0 } })); }} />
          </label>
          <p className="hint">Milled with the same allowances and board size as the face frame stock. Used for pilasters set to {sp.toLowerCase()}.</p>
        </section>
      ))}
    </>
  );
}

function FFRow({ g, open, toggle }: { g: FaceFrameResult['groups'][number]; open: boolean; toggle: () => void }) {
  return (
    <>
      <tr>
        <td className="num"><strong>{fmt(g.width)}</strong></td>
        <td className="num">{fmt(g.ripWidth)}</td>
        <td className="num">{g.count}</td>
        <td className="num">{fmtFeet(g.totalLength)}<span className="note">{lf(g.totalLength)}</span></td>
        <td className="num">{lf(g.cutLength)}</td>
        <td className="num">{fmt(g.longest)}</td>
        <td className="num">{g.strips.length}</td>
        <td><button className="mini" onClick={toggle} aria-expanded={open}>{open ? 'Hide' : 'Pieces'}</button></td>
      </tr>
      {open && (
        <tr className="ff-detail">
          <td colSpan={8}>
            <table>
              <thead><tr><th className="num">Qty</th><th className="num">Length</th><th>Part</th><th>Cabinets</th></tr></thead>
              <tbody>
                {g.pieces.map((p) => (
                  <tr key={p.length}><td className="num">{p.qty}</td><td className="num">{fmt(p.length)}</td><td>{p.names.join(', ')}</td><td className="cabs">{p.cabinets.join(', ')}</td></tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </>
  );
}

export function FaceFrameSummary() {
  const { result: r, stock: s, jobName, wood } = useFF();
  const project = useStore((st) => st.project);
  const others = useMemo(() => otherSpecies(project).map((sp) => ({ sp, bf: faceFrameNeeds(faceFramePieces(project, sp), stockFor(project, sp)).buyBF })), [project]);
  const woodBF = wood.reduce((t, g) => t + g.buyBF, 0);
  const tax = useStore((st) => st.project.settings.purchaseTax);
  const [copied, setCopied] = useState('');
  const plan = useMemo(() => jobSolidStock(project), [project]);
  const buy = boardsToBuy(plan);
  const pt = plan.totals.purchase;
  const buyText = [
    `Solid lumber: ${jobName}`,
    '',
    ...buy.map((l) => `${l.count} × ${l.species} ${l.size}, ${feetOf(l.l)}${l.kind === 'rough' ? ' (rough)' : ''}`),
    '',
    `${pt.boards} boards, ${Math.round(pt.lf)} lf, ${pt.bf.toFixed(1)} BF, spares included`,
  ].join('\n');
  const text = [
    `Face frame stock: ${jobName}`,
    `${s.species}${s.supplier ? `, from ${s.supplier}` : ''}`,
    '',
    ...r.groups.map((g) => `${fmt(g.width)} finished (rip ${fmt(g.ripWidth)}): ${g.count} pcs, ${fmtFeet(g.totalLength)} (${lf(g.cutLength)} with allowances)`),
    '',
    s.pricePerLF
      ? `Buy ${boardsText(r)} ${s.board} (${Math.ceil(r.buyLF)} lf, ${Math.round(s.waste * 100)}% waste included)`
      : `Buy about ${Math.ceil(r.buyBF)} BF (${boardsText(r)}, ${fmt(s.boardWidth)} wide, ${Math.round(s.waste * 100)}% waste included)`,
  ].join('\n');
  const copy = (what: string) => navigator.clipboard.writeText(what).then(() => setCopied('Copied.'), () => setCopied('Couldn’t reach the clipboard.'));
  return (
    <aside className="panel">
      <div className="panel-body">
        <Section title="To buy">
          <div className="big-stat"><span className="mono">{pt.boards}</span> boards</div>
          <p className="hint" style={{ marginTop: 0 }}>{Math.round(pt.lf)} lf, {pt.bf.toFixed(1)} BF, spares included: the cutting plan, over every board width stocked.</p>
          <ul className="assembly">{buy.map((l, i) => <li key={i}><span className="mono">{l.count}</span> × {l.size}, {feetOf(l.l)}{plan.groups.length > 1 || buy.some((x) => x.species !== l.species) ? ` (${l.species})` : ''}</li>)}</ul>
          <div className="order-actions" style={{ marginTop: 10 }}>
            <button onClick={() => copy(buyText)}>Copy the board list</button>
            {copied && <span className="ok">{copied}</span>}
          </div>
        </Section>
        <Section title="Quote basis">
          <p className="hint" style={{ marginTop: 0 }}>How the quote prices the solid stock (unchanged by the cutting plan).</p>
          <div className="big-stat"><span className="mono">{Math.ceil(r.buyBF + woodBF)}</span> board feet</div>
          {wood.map((g) => <p key={g.quarters} className="hint" style={{ marginTop: 0 }}>{g.quarters}/4 for tops, seats & caps: {Math.ceil(g.buyBF)} BF</p>)}
          <p className="hint" style={{ marginTop: 0 }}>Face frames: {s.pricePerLF ? `${boardsText(r)} ${s.board}, ${Math.ceil(r.buyLF)} lf at $${s.pricePerLF.toFixed(2)} = $${r.cost.toFixed(2)}` : `${Math.ceil(r.buyBF)} BF (4/4)`}</p>
          {others.map((o) => <p key={o.sp} className="hint" style={{ marginTop: 0 }}>{o.sp} (4/4): {Math.ceil(o.bf)} BF, listed separately</p>)}
          <table className="totals">
            <tbody>
              <tr><td>Finished face frames</td><td className="num">{r.netBF.toFixed(1)} BF</td></tr>
              <tr><td>Rough boards ({r.boards.length})</td><td className="num">{r.roughBF.toFixed(1)} BF</td></tr>
              <tr><td>Plus {Math.round(s.waste * 100)}% defect waste</td><td className="num">{r.buyBF.toFixed(1)} BF</td></tr>
              {s.pricePerBF > 0 && <tr><td>At ${s.pricePerBF.toFixed(2)}/BF</td><td className="num">${((r.buyBF + woodBF) * s.pricePerBF).toFixed(2)}</td></tr>}
              {s.pricePerBF > 0 && tax > 0 && <tr className="sum"><td>With {+(tax * 100).toFixed(3)}% sales tax</td><td className="num">${((r.buyBF + woodBF) * s.pricePerBF * (1 + tax)).toFixed(2)}</td></tr>}
            </tbody>
          </table>
          {!s.pricePerBF && !s.pricePerLF && <p className="hint">Enter your price per board foot to see the cost. It will feed the quote.</p>}
          <p className="hint">Yield from rough to finished: {r.buyBF ? Math.round((100 * r.netBF) / r.buyBF) : 0}%.</p>
          <div className="order-actions" style={{ marginTop: 10 }}>
            <button onClick={() => copy(text)}>Copy the quote's stock list</button>
          </div>
        </Section>
        <Section title="Widths in this job">
          <ul className="assembly">
            {r.groups.map((g) => <li key={g.width}><span className="mono">{fmt(g.width)}</span>: {lf(g.totalLength)}{g.width > 2 ? ' (includes extended stiles)' : ''}</li>)}
          </ul>
        </Section>
      </div>
    </aside>
  );
}
