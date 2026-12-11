// The project outline (CS-654 W5): the job's rooms, walls, cabinets and room components as a tree in the Design
// screen's left panel. Picking a row picks the thing in the design view and the inspector shows it; picking
// something in the view opens the way to its row and scrolls it into sight. Rows fold (kept per device), a
// search narrows them, the eye hides a thing in the view, a red count marks layout issues, and right-click (or
// the menu key) opens the same actions as everywhere else. The tree itself is model/outline.ts.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { picked, useStore } from '../store';
import { buildOutline, flatten, pathTo, searchOutline, type OutlineNode, type OutlineRef } from '../model/outline';
import { switchRoom } from '../model/rooms';
import { useNav } from '../three/navigation';
import { frameSelection } from './frame';
import { usePrefs } from './workspacePrefs';
import { useContextMenu } from './ContextMenu';
import { contextActions } from './actions';
import type { ViewMode } from '../store';

/** Rows open until shut: rooms, walls that have something on them, islands. The rest start shut. */
const openByDefault = (n: OutlineNode) => n.kind === 'room' || n.kind === 'islands' || n.kind === 'property' || n.kind === 'floor' || (n.kind === 'wall' && !!n.children?.length);

export function Outline({ issuesFor, ownIssues }: { issuesFor: (id: string) => string[]; ownIssues: (id: string) => number }) {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedId);
  const group = useStore((s) => s.group);
  const editing = useStore((s) => s.editing);
  const hidden = useNav((n) => n.hidden);
  const openKeys = usePrefs((p) => p.outline);
  const [q, setQ] = useState('');
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const tree = useRef<HTMLDivElement>(null);

  const nodes = useMemo(() => buildOutline(project), [project]);
  const all = useMemo(() => flatten(nodes), [nodes]);
  const matches = useMemo(() => searchOutline(nodes, q), [nodes, q]);
  const searching = q.trim().length > 0;
  const isOpen = (n: OutlineNode) => (searching ? true : openKeys[n.key] ?? openByDefault(n));
  const setOpen = (keys: string[], open: boolean) => {
    const next = { ...usePrefs.getState().outline };
    for (const k of keys) next[k] = open;
    usePrefs.getState().setPrefs({ outline: next });
  };

  // What is picked, as outline refs
  const pickedIds = useMemo(() => new Set(picked({ selectedId, group })), [selectedId, group]);
  const isPicked = (r?: OutlineRef) => !!r && (
    ((r.kind === 'cabinet' || r.kind === 'panel') && pickedIds.has(r.id)) ||
    (r.kind === 'opening' && editing?.kind === 'opening' && editing.id === r.id) ||
    ((r.kind === 'ceiling' || r.kind === 'lights' || r.kind === 'ladder' || r.kind === 'details') && editing?.kind === r.kind) ||
    (r.kind === 'room' && r.active && !selectedId && !editing));

  // Visible rows: the open branches (or, while searching, the matches and the rows above them)
  const rows = useMemo(() => {
    const out: { node: OutlineNode; depth: number; parent: string | null }[] = [];
    const walk = (list: OutlineNode[], depth: number, parent: string | null) => {
      for (const n of list) {
        if (searching && !matches.has(n.key)) continue;
        out.push({ node: n, depth, parent });
        if (n.children?.length && isOpen(n)) walk(n.children, depth + 1, n.key);
      }
    };
    walk(nodes, 0, null);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, openKeys, searching, matches]);

  // Picked in the view → open the way to its row and bring it into sight (not while searching)
  const target = selectedId ? pathTo(nodes, (r) => (r.kind === 'cabinet' || r.kind === 'panel') && r.id === selectedId)
    : editing && editing.kind !== 'cabinet' && editing.kind !== 'panel' ? pathTo(nodes, (r) => (editing.kind === 'opening' ? r.kind === 'opening' && r.id === editing.id : r.kind === editing.kind)) : null;
  const targetKey = target?.key ?? null;
  useEffect(() => {
    if (!target || searching) return;
    const shut = target.path.filter((k) => !(openKeys[k] ?? openByDefault(all.find((x) => x.node.key === k)!.node)));
    if (shut.length) setOpen(shut, true);
    setFocusKey(target.key);
    requestAnimationFrame(() => tree.current?.querySelector(`[data-key="${CSS.escape(target.key)}"]`)?.scrollIntoView({ block: 'nearest' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  const activate = (n: OutlineNode, add = false) => {
    const st = useStore.getState();
    const r = n.ref;
    if (!r) { if (n.children?.length) setOpen([n.key], !isOpen(n)); return; }
    if (r.kind === 'cabinet') { st.select(r.id, add); return; }
    if (r.kind === 'panel' || r.kind === 'opening') { st.edit({ kind: r.kind, id: r.id }); return; }
    if (r.kind === 'ceiling' || r.kind === 'lights' || r.kind === 'ladder' || r.kind === 'details') { st.edit({ kind: r.kind }); return; }
    if (r.kind === 'room') {
      if (r.active) st.select(null);
      else { useStore.setState({ selectedId: null, group: [], editing: null }); st.commit((p) => switchRoom(p, r.id)); }
      return;
    }
    if (r.kind === 'wall') { setOpen([n.key], !isOpen(n)); return; }
  };
  const twice = (n: OutlineNode) => {
    const r = n.ref;
    if (r?.kind === 'cabinet') frameSelection();
    else if (r?.kind === 'wall') { useStore.getState().setView(`elev-${r.wall}` as ViewMode); }
  };
  const menu = (n: OutlineNode, x: number, y: number) => {
    const r = n.ref;
    if (r?.kind === 'cabinet' && !pickedIds.has(r.id)) useStore.getState().select(r.id);
    if (r?.kind === 'cabinet') useContextMenu.getState().open(x, y);
    // W9: a room row has its own short menu (room actions only), when there are any
    if (r?.kind === 'room' && contextActions(r.id).length) useContextMenu.getState().open(x, y, r.id);
  };

  // Issues and hidden things, counted up the tree
  // A cabinet's row counts every issue that names it; a group counts each issue once, so the room's badge matches
  // the status bar (an issue between two cabinets is on both rows, once in the total)
  const groupIssues = (n: OutlineNode): number => (n.ref?.kind === 'cabinet' ? ownIssues(n.ref.id) : 0) + (n.children ?? []).reduce((s, c) => s + groupIssues(c), 0);
  const issueCount = (n: OutlineNode): number => (n.ref?.kind === 'cabinet' ? issuesFor(n.ref.id).length : groupIssues(n));
  const hideable = (n: OutlineNode): string[] => (n.ref && (n.ref.kind === 'cabinet' || n.ref.kind === 'panel') ? [n.ref.id] : (n.children ?? []).flatMap(hideable));

  const keys = (e: React.KeyboardEvent) => {
    const i = rows.findIndex((r) => r.node.key === focusKey);
    const row = rows[i];
    const go = (j: number) => { const r = rows[Math.max(0, Math.min(rows.length - 1, j))]; if (r) { setFocusKey(r.node.key); tree.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(r.node.key)}"]`)?.focus(); } };
    switch (e.key) {
      case 'ArrowDown': go(i + 1); break;
      case 'ArrowUp': go(i - 1); break;
      case 'Home': go(0); break;
      case 'End': go(rows.length - 1); break;
      case 'ArrowRight':
        if (!row) break;
        if (row.node.children?.length && !isOpen(row.node)) setOpen([row.node.key], true); else if (row.node.children?.length) go(i + 1);
        break;
      case 'ArrowLeft':
        if (!row) break;
        if (row.node.children?.length && isOpen(row.node) && !searching) setOpen([row.node.key], false); else if (row.parent) go(rows.findIndex((r) => r.node.key === row.parent));
        break;
      case 'Enter': if (row) activate(row.node, e.shiftKey || e.metaKey || e.ctrlKey); break;
      case ' ': if (row) activate(row.node, true); break;
      case 'ContextMenu': case 'F10':
        if (e.key === 'F10' && !e.shiftKey) return;
        if (row) { const b = (e.target as HTMLElement).getBoundingClientRect(); menu(row.node, b.left + 24, b.bottom); }
        break;
      default: return;
    }
    e.preventDefault();
  };

  const total = all.filter((x) => x.node.kind === 'cabinet').length;
  const hiddenHere = hidden.filter((id) => all.some((x) => x.node.ref && 'id' in x.node.ref && x.node.ref.id === id)).length;
  return (
    <div className="outline">
      <div className="ol-tools">
        <input type="search" className="ol-search" placeholder={`Find in ${total} cabinets, walls, rooms…`} aria-label="Find in the outline" value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { const first = rows.find((r) => r.node.ref && r.node.ref.kind !== 'wall' && matches.has(r.node.key) && searchOutline([{ ...r.node, children: undefined }], q).size); if (first) { activate(first.node); setFocusKey(first.node.key); } }
            if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); setFocusKey(rows[0].node.key); tree.current?.querySelector<HTMLElement>('[role=treeitem]')?.focus(); }
            if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); }
          }} />
        <div className="ol-row-tools">
          <button className="mini" title="Open every group" aria-label="Open every outline group" onClick={() => setOpen(all.filter((x) => x.node.children?.length).map((x) => x.node.key), true)}>Open all</button>
          <button className="mini" title="Shut every group but the rooms" aria-label="Shut every outline group" onClick={() => setOpen(all.filter((x) => x.node.children?.length && x.node.kind !== 'room').map((x) => x.node.key), false)}>Close all</button>
          {hiddenHere > 0 && <button className="mini" onClick={() => useNav.getState().showAll()}>Show hidden ({hiddenHere})</button>}
        </div>
      </div>
      {searching && rows.length === 0 && <p className="hint">Nothing called “{q}” in this room. Other rooms are searched once they're open.</p>}
      <div ref={tree} className="ol-tree" role="tree" aria-label="Project outline" aria-multiselectable="true" onKeyDown={keys}
        onFocus={(e) => { const k = (e.target as HTMLElement).dataset.key; if (k && k !== focusKey) setFocusKey(k); }}>
        {rows.map(({ node, depth }) => {
          const ids = hideable(node);
          const off = ids.length > 0 && ids.every((id) => hidden.includes(id));
          return (
            <Row key={node.key} node={node} depth={depth} open={node.children?.length ? isOpen(node) : undefined}
              picked={isPicked(node.ref)} focused={(focusKey ?? rows[0]?.node.key) === node.key} issues={issueCount(node)} off={off} canHide={ids.length > 0 && node.kind !== 'room'}
              onPick={(add) => { setFocusKey(node.key); activate(node, add); }}
              onTwice={() => twice(node)}
              onToggle={() => setOpen([node.key], !isOpen(node))}
              onMenu={(x, y) => { setFocusKey(node.key); menu(node, x, y); }}
              onEye={() => { const nav = useNav.getState(); if (off) ids.forEach((id) => nav.show(id)); else ids.forEach((id) => nav.hide(id)); }} />
          );
        })}
      </div>
    </div>
  );
}

const Row = memo(function Row({ node, depth, open, picked: on, focused, issues, off, canHide, onPick, onTwice, onToggle, onMenu, onEye }: {
  node: OutlineNode; depth: number; open: boolean | undefined; picked: boolean; focused: boolean; issues: number; off: boolean; canHide: boolean;
  onPick: (add: boolean) => void; onTwice: () => void; onToggle: () => void; onMenu: (x: number, y: number) => void; onEye: () => void;
}) {
  return (
    <div className={`ol-row k-${node.kind}${on ? ' on' : ''}${off ? ' off' : ''}`} style={{ paddingLeft: 4 + depth * 14 }}>
      {open !== undefined ? <button className="ol-twisty" tabIndex={-1} aria-hidden="true" onClick={onToggle}>{open ? '▾' : '▸'}</button> : <span className="ol-twisty" />}
      <div role="treeitem" data-key={node.key} tabIndex={focused ? 0 : -1} aria-level={depth + 1} aria-selected={on} aria-expanded={open}
        className="ol-item" title={node.ref?.kind === 'room' && !node.ref.active ? `Open ${node.label}` : undefined}
        onClick={(e) => onPick(e.shiftKey || e.metaKey || e.ctrlKey)} onDoubleClick={onTwice}
        onContextMenu={(e) => { e.preventDefault(); onMenu(e.clientX, e.clientY); }}>
        <span className="ol-label">{node.label}</span>
        {node.detail && <span className="ol-detail">{node.detail}</span>}
        {issues > 0 && <span className="ol-issues" title={`${issues} layout issue${issues === 1 ? '' : 's'}`} aria-label={`${issues} issue${issues === 1 ? '' : 's'}`}>{issues}</span>}
      </div>
      {canHide && <button className={`ol-eye${off ? ' off' : ''}`} tabIndex={-1} aria-label={`${off ? 'Show' : 'Hide'} ${node.label} in the view`} title={off ? 'Hidden in the view: show it' : 'Hide in the view'} onClick={onEye}>{off ? '◌' : '●'}</button>}
    </div>
  );
});
