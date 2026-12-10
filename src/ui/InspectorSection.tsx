// A collapsible section of the docked inspector (CS-654 W4). Open or shut is kept per device in the workspace
// preferences, by section id, so "Openings" stays open from one cabinet to the next. Double-clicking something in
// the design (or a room item from Add) asks the store to reveal a section: it opens and scrolls into view.
import { createContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { useStore } from '../store';
import { usePrefs } from './workspacePrefs';

/** Inside the inspector, a plain `Section` (fields.tsx) becomes collapsible under this id prefix; null turns that off
 *  again for the sections inside a section. */
/** Inside a host, a plain `Section` folds; `shut` starts its sections shut (the room's settings). */
export const SectionHost = createContext<{ prefix: string; shut?: boolean } | null>(null);

// The last reveal acted on: one double-click opens one section once, not again each time a section mounts
let handled = 0;

export function ISection({ id, title, defaultOpen = false, count, aside, children }: {
  id: string; title: string; defaultOpen?: boolean; count?: number; aside?: ReactNode; children: ReactNode;
}) {
  const stored = usePrefs((p) => p.sections[id]);
  const open = stored ?? defaultOpen;
  const reveal = useStore((s) => s.reveal);
  const ref = useRef<HTMLElement>(null);
  const uid = useId();
  useEffect(() => {
    if (!reveal || reveal.n <= handled || !id.endsWith(`:${reveal.section}`)) return;
    handled = reveal.n;
    if (!open) usePrefs.getState().setSection(id, true);
    requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }));
  }, [reveal, id, open]);
  return (
    <section ref={ref} className={`isec${open ? ' open' : ''}`} data-sec={id}>
      <h3 className="isec-h">
        <button id={`${uid}-h`} className="isec-head" aria-expanded={open} aria-controls={`${uid}-b`} onClick={() => usePrefs.getState().setSection(id, !open)}>{title}</button>
        {count != null && <span className="isec-count" aria-label={`${count}`}>{count}</span>}
        {open && aside}
      </h3>
      {open && <div id={`${uid}-b`} className="isec-body" role="region" aria-labelledby={`${uid}-h`}><SectionHost.Provider value={null}>{children}</SectionHost.Provider></div>}
    </section>
  );
}

/** Open or shut every section listed: the inspector's "Open all" and "Close all". */
export function setSections(ids: string[], open: boolean) {
  const p = usePrefs.getState();
  p.setPrefs({ sections: { ...p.sections, ...Object.fromEntries(ids.map((i) => [i, open])) } });
}
