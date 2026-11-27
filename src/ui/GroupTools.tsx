// The group panel's editing tools: sizes (with locks) for every cabinet picked, Match properties from
// one of them, and arranging them along their wall. Each change is one undo, touches only what it says,
// and is checked afterwards: anything that would make a picked cabinet unbuildable is reported.
import { useMemo, useState } from 'react';
import { useStore } from '../store';
import type { Cabinet, Project } from '../model/types';
import { cabinetProps, categoryLabel, matchProps, PLACEMENT_CATEGORIES, setProp, shared, type PropCategory } from '../model/cabinetProps';
import { alignDepth, alignVertical, equalGaps, fitRun, matchRows, pack, runSpan, type ArrangeResult } from '../model/arrange';
import { cabinetChecks } from '../model/validate';
import { fmt } from '../units';
import { Field, LengthInput, Section } from './fields';

/** Run a change on the project as one undo; say what it couldn't do, and what the result breaks. */
function useChange(ids: string[]) {
  const commit = useStore((s) => s.commit);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);
  const run = (fn: (p: Project) => { cabinets: Cabinet[]; problems?: string[]; kept?: string[] }, ok: string) => {
    const p = useStore.getState().project;
    const r = fn(p);
    if (r.problems?.length) { setMsg({ kind: 'warn', text: `Nothing changed: ${r.problems.join(' ')}` }); return; }
    commit((cur) => ({ ...cur, cabinets: r.cabinets }));
    const next = useStore.getState().project;
    const blocks = next.cabinets.filter((c) => ids.includes(c.id)).flatMap((c) => cabinetChecks(next, c)).filter((x) => x.level === 'block');
    const kept = r.kept?.length ? ` Left as they were (locked): ${r.kept.join(', ')}.` : '';
    setMsg(blocks.length ? { kind: 'warn', text: `${ok}${kept} Now check: ${blocks.slice(0, 3).map((b) => b.message).join(' ')} (Undo puts it back.)` } : { kind: 'ok', text: `${ok}${kept}` });
  };
  return { run, msg };
}

/** Width, height, depth and elevation for all of them, each with a lock. */
export function GroupSizes({ cabs }: { cabs: Cabinet[] }) {
  const ids = cabs.map((c) => c.id);
  const { run, msg } = useChange(ids);
  const commit = useStore((s) => s.commit);
  const dims = cabinetProps.filter((p) => p.category === 'dimensions');
  const toggleLock = (d: 'width' | 'height' | 'depth', on: boolean) => commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => {
    if (!ids.includes(c.id)) return c;
    const locks = { ...c.locks, [d]: on || undefined };
    return { ...c, locks: Object.values(locks).some(Boolean) ? locks : undefined };
  }) }));
  return (
    <Section title="Sizes">
      <div className="grid2">
        {dims.map((p) => {
          const { mixed, value } = shared(cabs, p);
          const lockedN = p.lock ? cabs.filter((c) => c.locks?.[p.lock!]).length : 0;
          return (
            <div key={p.id}>
              <Field label={p.label} htmlFor={`gs-${p.id}`}>
                <LengthInput id={`gs-${p.id}`} value={mixed ? null : (value as number)} allowAuto placeholder={mixed ? 'mixed' : ''} onChange={(v) => { if (v != null) run((proj) => setProp(proj.cabinets, ids, p, v), `${p.label} set to ${fmt(v)}.`); }} />
              </Field>
              {p.lock && (
                <label className="lock-toggle"><input type="checkbox" checked={lockedN === cabs.length} ref={(el) => { if (el) el.indeterminate = lockedN > 0 && lockedN < cabs.length; }} onChange={(e) => toggleLock(p.lock!, e.target.checked)} /> Lock {p.lock}{lockedN > 0 && lockedN < cabs.length ? ` (${lockedN} locked)` : ''}</label>
              )}
            </div>
          );
        })}
      </div>
      <p className="hint">A locked size stays put when cabinets are fitted to a run, spaced or resized with an assembly. Setting a size here skips the cabinets that have it locked.</p>
      {msg && <p className={msg.kind}>{msg.text}</p>}
    </Section>
  );
}

/** Copy chosen properties from one picked cabinet to the others. */
export function MatchProperties({ cabs, primary }: { cabs: Cabinet[]; primary: string }) {
  const ids = cabs.map((c) => c.id);
  const { run, msg } = useChange(ids);
  const [source, setSource] = useState(primary);
  const cats = useMemo(() => [...new Set(cabinetProps.map((p) => p.category))] as PropCategory[], []);
  // Everything but sizes and face rows ticked to start; those only when asked for
  const [on, setOn] = useState<Set<string>>(() => new Set(cabinetProps.filter((p) => !PLACEMENT_CATEGORIES.includes(p.category) && p.id !== 'c:elevation').map((p) => p.id)));
  const src = cabs.find((c) => c.id === source) ?? cabs[0];
  const flip = (id: string, v: boolean) => setOn((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n; });
  const targets = cabs.filter((c) => c.id !== src.id);
  return (
    <Section title="Match properties">
      <Field label="Copy from" htmlFor="mp-src">
        <select id="mp-src" value={src.id} onChange={(e) => setSource(e.target.value)}>{cabs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </Field>
      {cats.map((cat) => {
        const props = cabinetProps.filter((p) => p.category === cat);
        const n = props.filter((p) => on.has(p.id)).length;
        return (
          <details key={cat} className="match-cat">
            <summary>
              <label onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={n === props.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < props.length; }} onChange={(e) => props.forEach((p) => flip(p.id, e.target.checked))} /> {categoryLabel[cat]}</label>
              {PLACEMENT_CATEGORIES.includes(cat) && <span className="muted"> (only when ticked)</span>}
            </summary>
            <div className="checks">{props.map((p) => <label key={p.id}><input type="checkbox" checked={on.has(p.id)} onChange={(e) => flip(p.id, e.target.checked)} /> {p.label}</label>)}</div>
          </details>
        );
      })}
      <div className="order-actions">
        <button className="primary" disabled={!on.size || !targets.length} onClick={() => run((p) => matchProps(p.cabinets, src.id, targets.map((t) => t.id), [...on]), `Copied ${on.size} propert${on.size === 1 ? 'y' : 'ies'} from ${src.name} to ${targets.map((t) => t.name).join(', ')}.`)}>Copy to {targets.length} cabinet{targets.length === 1 ? '' : 's'}</button>
      </div>
      <p className="hint">Names, walls and places are never copied; sizes and face rows only when ticked, and a locked size stays.</p>
      {msg && <p className={msg.kind}>{msg.text}</p>}
    </Section>
  );
}

/** Line them up, space them, fit them to a run. */
export function ArrangeSection({ cabs, primary }: { cabs: Cabinet[]; primary: string }) {
  const ids = cabs.map((c) => c.id);
  const { run, msg } = useChange(ids);
  const ref = cabs.find((c) => c.id === primary) ?? cabs[0];
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const go = (fn: (p: Project) => ArrangeResult, ok: string) => run(fn, ok);
  // The ends typed in, else where the run starts and ends now
  const ends = (p: Project) => { const now = runSpan(p, ids); return { from: from ?? now.from, to: to ?? now.to }; };
  return (
    <Section title="Arrange">
      <p className="hint">Lined up with {ref.name} (the one clicked last).</p>
      <div className="order-actions">
        <button className="mini" onClick={() => go((p) => alignVertical(p, ids, 'top', ref.id), `Tops lined up with ${ref.name}.`)}>Tops</button>
        <button className="mini" onClick={() => go((p) => alignVertical(p, ids, 'bottom', ref.id), `Bottoms lined up with ${ref.name}.`)}>Bottoms</button>
        <button className="mini" onClick={() => go((p) => alignVertical(p, ids, 'center', ref.id), `Centers lined up with ${ref.name}.`)}>Centers</button>
        <button className="mini" onClick={() => go((p) => alignDepth(p, ids, 'front', ref.id), `Fronts lined up with ${ref.name}.`)}>Fronts</button>
        <button className="mini" onClick={() => go((p) => alignDepth(p, ids, 'back', ref.id), `Backs lined up with ${ref.name}.`)}>Backs</button>
        <button className="mini" onClick={() => go((p) => matchRows(p, ids, ref.id), `Rows lined up with ${ref.name}.`)}>Rails & drawers</button>
      </div>
      <div className="order-actions">
        <button className="mini" onClick={() => go((p) => equalGaps(p, ids), 'Spaced evenly.')}>Equal gaps</button>
        <button className="mini" onClick={() => go((p) => pack(p, ids), 'Pushed together.')}>Pack together</button>
        <button className="mini" onClick={() => go((p) => fitRun(p, ids, 'equal'), 'Equal widths, the run’s ends kept.')}>Equal widths</button>
      </div>
      <div className="grid3">
        <Field label="Run from" htmlFor="ar-from"><LengthInput id="ar-from" value={from} allowAuto placeholder="its left end" onChange={setFrom} /></Field>
        <Field label="Run to" htmlFor="ar-to"><LengthInput id="ar-to" value={to} allowAuto placeholder="its right end" onChange={setTo} /></Field>
        <div className="order-actions" style={{ alignSelf: 'end' }}>
          <button className="mini" onClick={() => go((p) => fitRun(p, ids, 'equal', ends(p)), 'Fitted, equal widths.')}>Fit equal</button>
          <button className="mini" onClick={() => go((p) => fitRun(p, ids, 'proportional', ends(p)), 'Fitted, in proportion.')}>Fit in proportion</button>
        </div>
      </div>
      <p className="hint">Locked widths stay; the others share the rest. If it can’t be done (a locked width leaves no room, a cabinet would come out under 6") nothing changes and it says why.</p>
      {msg && <p className={msg.kind}>{msg.text}</p>}
    </Section>
  );
}
