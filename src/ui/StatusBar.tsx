// The design's status bar (CS-654 W2): the layout issues (a list that picks and frames each cabinet), what's
// picked, the view and how to move it, and the live estimate (owner decision D4). It replaces the issue
// overlay and the hint over the view. Present and Meeting never show it: they replace the whole screen.
import { useEffect, useState } from 'react';
import { picked, useStore } from '../store';
import { useNav } from '../three/navigation';
import { priceQuote } from '../model/quote';
import { useShop } from '../shop/shop';
import { wallNames } from '../model/layout';
import { fmt } from '../units';
import type { Issue } from '../model/layout';
import { PopButton } from './Menu';
import { useDesignUi } from './designUi';
import { navHint } from './ViewTools';
import { frameSelection } from './frame';
import { usePrefs } from './workspacePrefs';

const money = (v: number) => '$' + Math.round(v).toLocaleString('en-US');
const kindName: Record<string, string> = { base: 'Base', wall: 'Wall', tall: 'Tall', pilaster: 'Pilaster', shelf: 'Floating shelf', mantel: 'Mantel' };

export function StatusBar({ issues, has3d }: { issues: Issue[]; has3d: boolean }) {
  return (
    <footer className="statusbar" aria-label="Status">
      <IssuesButton issues={issues} />
      <Selection />
      <ViewStatus has3d={has3d} />
      <span className="spacer" />
      <PriceChip />
    </footer>
  );
}

function IssuesButton({ issues }: { issues: Issue[] }) {
  const pop = useDesignUi((s) => s.pop);
  const setPop = useDesignUi((s) => s.setPop);
  const cabinets = useStore((s) => s.project.cabinets);
  const shown = issues.filter((i) => !i.echo);
  if (!shown.length) return <span className="st-ok" title="No layout issues">✓ No layout issues</span>;
  const go = (i: Issue) => {
    setPop(null);
    if (!cabinets.some((c) => c.id === i.cabinetId)) return;
    useStore.getState().select(i.cabinetId);
    // After the selection lands, so the frame fits the cabinet just picked
    requestAnimationFrame(() => frameSelection());
  };
  return (
    <PopButton label={<><span className="st-warn" aria-hidden="true">⚠</span> {shown.length} layout issue{shown.length > 1 ? 's' : ''}</>} title="The layout issues: pick one to select and frame its cabinet" panelLabel="Layout issues"
      open={pop === 'issues'} setOpen={(o) => setPop(o ? 'issues' : null)} align="up" className="issues-menu">
      <ul className="issue-list">
        {shown.map((i, n) => {
          const cab = cabinets.find((c) => c.id === i.cabinetId);
          return (
            <li key={n}>
              <button onClick={() => go(i)} disabled={!cab} title={cab ? 'Select and frame it' : undefined}>
                <span>{i.message}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </PopButton>
  );
}

function Selection() {
  const sel = useStore((s) => s.selectedId);
  const group = useStore((s) => s.group);
  const project = useStore((s) => s.project);
  const many = picked({ selectedId: sel, group }).length;
  const cab = project.cabinets.find((c) => c.id === sel);
  const panel = (project.panels ?? []).find((p) => p.id === sel);
  let text: string;
  if (many > 1) text = `${many} picked`;
  else if (cab) text = `${cab.name ? `${cab.name} · ` : ''}${kindName[cab.kind] ?? cab.kind} · ${fmt(cab.width)} × ${fmt(cab.height)} × ${fmt(cab.depth)} · ${wallNames[cab.wall]}`;
  else if (panel) text = `Panel · ${wallNames[panel.wall]}`;
  else text = `Nothing picked · ${project.cabinets.length} cabinet${project.cabinets.length === 1 ? '' : 's'}`;
  return <span className="st-sel" aria-live="polite">{text}</span>;
}

function ViewStatus({ has3d }: { has3d: boolean }) {
  const view = useStore((s) => s.view);
  const nav = useNav();
  const name = view === '3d' ? '3D' : view === 'plan' ? 'Plan · back wall at top' : `${wallNames[view.slice(5) as keyof typeof wallNames]} elevation`;
  return <span className="st-view">{name}{has3d ? ` · ${navHint(view, nav.pointer, nav.mode, nav.walk)}` : ''}</span>;
}

/** The estimate total, the same figure as the Quote card on Estimate; worked out a moment after an edit stops. */
function PriceChip() {
  const show = usePrefs((p) => p.showPrice);
  const project = useStore((s) => s.project);
  const height = useShop((s) => s.height);
  const [total, setTotal] = useState<number | null>(null);
  const [stale, setStale] = useState(true);
  useEffect(() => {
    if (!show) return;
    setStale(true);
    const t = setTimeout(() => { try { setTotal(priceQuote(project).total); } catch { setTotal(null); } setStale(false); }, 350);
    return () => clearTimeout(t);
  }, [project, height, show]);
  if (!show) return null;
  return (
    <button className={`price-chip${stale ? ' stale' : ''}`} title="The estimate total, as on the Estimate screen. Open the Estimate. (This device shows it; turn it off in Settings.)"
      onClick={() => useStore.getState().setMode('quote')}>
      Estimate <b className="num">{total == null ? '…' : money(total)}</b>
    </button>
  );
}
