// Showing the design to the customer in person: the 3D view and the wall elevations, full screen,
// with only the view buttons. No cabinet names, issues, prices, orders or settings, and nothing
// to click by mistake: a drag only turns or slides the view.
import { Design2D, Parts2D, Viewport3D } from './Viewport';
import { tableParts } from '../model/tableParts';
import { useEffect, useMemo, useState } from 'react';
import { furnitureOf } from '../model/furniture';
import { PieceScene } from '../three/PieceScene';
import { useStore, type ViewMode } from '../store';
import { Scene } from '../three/Scene';
import { useNav, zoomStep } from '../three/navigation';
import { wallNames, wallOrder } from '../model/layout';
import { tvsOf } from '../model/tv';
import { clientName } from '../model/client';
import { activeAltId, altTabs, clientAltIds, switchAlt } from '../model/alternatives';
import { presentationData } from '../model/presentation';
import { planOf } from './PresentationPlan';

const none = new Set<string>();

export function Present() {
  const project = useStore((s) => s.project);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const setPresent = useStore((s) => s.setPresent);
  const nav = useNav();
  // A piece of furniture shown on its own, or the room
  const [solo, setSolo] = useState<string | null>(null);
  const [soloKey, setSoloKey] = useState(0);
  // The presentation's own pages: pictures, side by side, prices
  const [page, setPage] = useState<'' | 'pictures' | 'compare' | 'pricing'>('');
  const [pic, setPic] = useState(0);
  const commit = useStore((s) => s.commit);
  const plan = planOf(project);
  const data = useMemo(() => presentationData(project, plan), [project, plan]);
  // Only designs shown in this presentation (cleared for the client); an internal one is never on screen
  const tabs = altTabs(project).filter((t) => data.alternatives.some((a) => a.id === t.id));
  const onScreen = activeAltId(project);
  useEffect(() => {
    const first = data.alternatives[0]?.id;
    if (altTabs(project).length > 1 && first && !clientAltIds(project).includes(onScreen)) commit((p) => switchAlt(p, first));
  }, [onScreen]); // eslint-disable-line react-hooks/exhaustive-deps
  const pics = data.alternatives.flatMap((a) => a.pictures.map((x) => ({ ...x, alt: data.alternatives.length > 1 ? a.name : '' })));
  const pieces = furnitureOf(project);
  const piece = pieces.find((t) => t.id === solo) ?? null;
  // Only the walls with work on them
  const walls = useMemo(() => wallOrder.filter((w) => project.cabinets.some((c) => c.wall === w) || (project.panels ?? []).some((x) => x.wall === w) || tvsOf(project).some((t) => t.wall === w)), [project]);
  const views: { v: ViewMode; label: string }[] = [{ v: '3d', label: '3D' }, ...walls.map((w) => ({ v: `elev-${w}` as ViewMode, label: wallNames[w] }))];
  useEffect(() => {
    if (view === 'plan') setView('3d');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPresent(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, setView, setPresent]);
  const name = project.client ? clientName({ first: '', last: '', ...project.client } as Parameters<typeof clientName>[0]) : '';

  return (
    <div className="present">
      <header className="present-bar">
        <div className="present-title"><strong>CJC Custom Carpentry</strong><span>{name || project.name}</span></div>
        <div className="seg" role="tablist" aria-label="View">
          {plan.show.pictures && pics.length > 0 && <button role="tab" aria-selected={page === 'pictures'} className={page === 'pictures' ? 'on' : ''} onClick={() => setPage('pictures')}>Pictures</button>}
          {views.map((v) => <button key={v.v} role="tab" aria-selected={!page && !piece && view === v.v} className={!page && !piece && view === v.v ? 'on' : ''} onClick={() => { setPage(''); setSolo(null); setView(v.v); }}>{v.label}</button>)}
          {plan.show.compare && data.alternatives.length > 1 && <button role="tab" aria-selected={page === 'compare'} className={page === 'compare' ? 'on' : ''} onClick={() => setPage('compare')}>Side by side</button>}
          {plan.show.pricing && <button role="tab" aria-selected={page === 'pricing'} className={page === 'pricing' ? 'on' : ''} onClick={() => setPage('pricing')}>{data.options.length && plan.show.options ? 'Prices and upgrades' : 'Price'}</button>}
          {pieces.map((t) => <button key={t.id} role="tab" aria-selected={!page && piece?.id === t.id} className={!page && piece?.id === t.id ? 'on' : ''} onClick={() => { setPage(''); setSolo(t.id); }} title="On its own, to look over up close">{t.name}</button>)}
        </div>
        <div className="present-tools">
          {tabs.length > 1 && !page && (
            <span className="seg" role="group" aria-label="Design">{tabs.map((t) => <button key={t.id} className={activeAltId(project) === t.id ? 'on' : ''} aria-pressed={activeAltId(project) === t.id} title="The same view, this design" onClick={() => commit((p) => switchAlt(p, t.id))}>{t.name}</button>)}</span>
          )}
          {!piece && view === '3d' && <button className={nav.walk ? 'on' : ''} aria-pressed={nav.walk} onClick={() => nav.setWalk(!nav.walk)} title="Stand in the room: drag to look around, tap the floor to walk there, tap a cabinet to walk up to it">{nav.walk ? 'Back to overview' : 'Stand in the room'}</button>}
          {!piece && view === '3d' && nav.walk && <button onClick={nav.turnAround}>Turn around</button>}
          {!piece && !nav.walk && <button className="icon-btn" aria-label="Zoom out" onClick={() => zoomStep(false)}>−</button>}
          {!piece && !nav.walk && <button className="icon-btn" aria-label="Zoom in" onClick={() => zoomStep(true)}>+</button>}
          <button onClick={() => (piece ? setSoloKey((k) => k + 1) : nav.reset())}>Reset view</button>
          {!piece && view === '3d' && <button className={nav.allOpen ? 'on' : ''} aria-pressed={nav.allOpen} onClick={() => nav.setAllOpen(!nav.allOpen)} title="Or tap a cabinet to open just that one">{nav.allOpen ? 'Close doors' : 'Open doors'}</button>}
          <button className="primary" onClick={() => setPresent(false)} title="Back to the design (Esc)">Exit</button>
        </div>
      </header>
      <main className="stage present-stage">
        {page === 'pictures' && pics.length ? (
          <div className="present-page present-pics">
            <figure>
              <img src={pics[Math.min(pic, pics.length - 1)].url} alt={pics[Math.min(pic, pics.length - 1)].name} />
              <figcaption>{pics[Math.min(pic, pics.length - 1)].alt ? `${pics[Math.min(pic, pics.length - 1)].alt}: ` : ''}{pics[Math.min(pic, pics.length - 1)].name}{pics[Math.min(pic, pics.length - 1)].label && <span className="ai-cap">{pics[Math.min(pic, pics.length - 1)].label}: may differ from the engineered design</span>}</figcaption>
            </figure>
            {pics.length > 1 && <div className="present-nav"><button onClick={() => setPic((pic - 1 + pics.length) % pics.length)} aria-label="Previous">‹</button><span>{Math.min(pic, pics.length - 1) + 1} of {pics.length}</span><button onClick={() => setPic((pic + 1) % pics.length)} aria-label="Next">›</button></div>}
          </div>
        ) : page === 'compare' ? (
          <div className="present-page">
            <table className="present-cmp"><thead><tr><th />{data.alternatives.map((a) => <th key={a.id}>{a.name}<br /><span className="muted">Design reference {a.ref}</span></th>)}</tr></thead>
              <tbody>{(['Finish', 'Doors', 'Hardware', 'Tops', 'Lighting'] as const).map((k) => <tr key={k}><th>{k}</th>{data.alternatives.map((a) => <td key={a.id}>{a.compare[k] || '—'}</td>)}</tr>)}
                {plan.show.pricing && <tr><th>Price</th>{data.alternatives.map((a) => <td key={a.id}><b>${Math.round(a.price).toLocaleString('en-US')}</b></td>)}</tr>}</tbody></table>
            {data.pairs.map((pr) => <div key={pr.shot}><h3>{pr.shot}</h3><div className="present-pair">{pr.byAlt.map((x) => <figure key={x.altId}><img src={x.url} alt="" /><figcaption>{x.name}</figcaption></figure>)}</div></div>)}
            {data.lighting.map((l) => <div key={l.shot}><h3>{l.shot}: day and evening</h3><div className="present-pair">{l.byMood.map((x) => <figure key={x.mood}><img src={x.url} alt="" /><figcaption>{x.mood === 'day' ? 'Daylight' : x.mood === 'golden' ? 'Late afternoon' : 'Evening, lights on'}</figcaption></figure>)}</div></div>)}
            {!data.pairs.length && <p className="hint">Tip: Photo render → “Every alternative, same views” makes matching pictures to compare here.</p>}
          </div>
        ) : page === 'pricing' ? (
          <div className="present-page">
            {data.alternatives.map((a) => <div key={a.id} className="present-price"><h3>{data.alternatives.length > 1 ? a.name : 'Your project'}</h3><p className="muted">Design reference {a.ref}</p><p className="big">${Math.round(a.price).toLocaleString('en-US')}</p><p className="muted">Deposit ${Math.round(a.deposit).toLocaleString('en-US')}</p></div>)}
            {plan.show.options && data.options.length > 0 && <><h3>Optional upgrades</h3><table className="present-cmp"><tbody>{data.options.map((o) => <tr key={o.id}><th>{o.label}{o.items.length ? <div className="muted">{o.items.join('; ')}</div> : null}</th><td>add ${Math.round(o.price).toLocaleString('en-US')}</td></tr>)}</tbody></table></>}
            {data.notes.trim() && <div className="present-notes">{data.notes.split(/\n{2,}/).map((x, i) => <p key={i}>{x}</p>)}</div>}
            {data.disclaimers.map((x, i) => <p key={i} className="muted small">{x}</p>)}
          </div>
        ) : piece ? (
          <>
            <div className="view-caption">Drag to turn it · scroll or pinch to zoom in on the details</div>
            <Viewport3D what="Showing this piece" fallback={<Parts2D name={piece.name} parts={tableParts(piece)} />}><PieceScene key={`${piece.id}-${soloKey}`} t={piece} /></Viewport3D>
          </>
        ) : (
          <>
            {view === '3d' && <div className="view-caption">Drag to turn the room · tap a cabinet to open it</div>}
            <Viewport3D what="Showing the design" fallback={<Design2D view={view} />}><Scene issueIds={none} /></Viewport3D>
          </>
        )}
      </main>
    </div>
  );
}
