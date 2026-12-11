// One list of the app's actions: label, group, key, when it applies and what it does. The header buttons,
// keyboard shortcuts and command search (⌘K) all read it, and the coming toolbar menus, context menu and add
// palette will too, so an action has one name, one tooltip and one key wherever it appears.
// Ids are stable: command-search favorites are kept by id on this device.
import { picked, useStore, type ViewMode } from '../store';
import { useExchangeFlag } from '../exchange/flag';
import { useConsult } from './consult';
import { addAlt } from '../model/alternatives';
import { saveToDropbox } from './Clients';
import { useDesignUi } from './designUi';
import { frameSelection } from './frame';
import { useNav } from '../three/navigation';
import { saveToMine } from './mine';
import { fitPanels, panelLayout, usePrefs } from './workspacePrefs';

type Mode = Parameters<ReturnType<typeof useStore.getState>['setMode']>[0];

/** What an action may need from the app shell (dialogs live there). */
export interface ActionContext {
  openDialog: (kind: 'file' | 'new' | 'drawer' | 'keys') => void;
  toggleSearch: () => void;
}

/** A key that runs the action. `mod` is ⌘ on a Mac, Ctrl elsewhere; 'any' ignores modifiers. */
/** A plain key (mod false) never fires with ⌥ held either, so ⌥-shortcuts of the browser or OS pass through. */
export interface KeySpec { key: string; mod: boolean | 'any'; shift?: boolean }

export type Where = 'header' | 'palette' | 'shortcut' | 'toolbar' | 'menu' | 'context';

export interface Action {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  /** Shown in tooltips and command search, e.g. "⌘Z". */
  keyLabel?: string;
  keys?: KeySpec[];
  /** Keys also work while typing in a field (only ⌘K today). */
  inFields?: boolean;
  /** Leave the key's default behavior alone (Escape). */
  keepDefault?: boolean;
  /** Whether the action applies now; a shortcut that doesn't apply does nothing. */
  when?: () => boolean;
  where: Where[];
  /** One short sentence for the tooltip after the label and key. */
  hint?: string;
  run: (ctx: ActionContext) => void;
}

const st = () => useStore.getState();
/** A single cabinet (or panel) picked in Design, with no editor open. */
const oneInDesign = () => { const s = st(); return !!s.selectedId && s.mode === 'design' && !s.editing && picked(s).length <= 1; };
/** Design is on screen (single-key tools apply). */
const inDesign = () => st().mode === 'design';
const anyInDesign = () => { const s = st(); return !!s.selectedId && s.mode === 'design' && !s.editing; };
/** The one cabinet picked in Design (not a wall panel), if any. */
const oneCab = () => { const s = st(); if (!oneInDesign()) return null; return s.project.cabinets.find((c) => c.id === s.selectedId) ?? null; };

/** Every screen, by its name in the new shell; the old tab names stay searchable (⌘K "go quote" still works). */
export const workspaces: [string, Mode, string][] = [['Home', 'dash', 'dashboard'], ['Clients', 'clients', ''], ['Design', 'design', 'project'], ['Cut lists', 'cutlist', 'sheet cutlist shop'], ['Orders', 'orders', 'purchasing buy eagle doors drawer fronts hardware release order list shop'], ['Solid wood', 'faceframe', 'face frame shop'], ['Estimate', 'quote', 'quote price project'], ['Drawings', 'drawings', 'project'], ['Present', 'render', 'rendering pictures presentation project'], ['Part builder', 'parts', 'parts project'], ['Furniture builder', 'furniture', 'furniture project'], ['Job & clock', 'job', 'shop'], ['Money', 'money', 'business'], ['Planning & books', 'biz', 'business bank rules expense review pipeline'], ['Settings', 'settings', 'shop standards layout reset']];
export const designViews: [string, ViewMode][] = [['3D', '3d'], ['Plan', 'plan'], ['Back wall elevation', 'elev-back'], ['Left wall elevation', 'elev-left'], ['Right wall elevation', 'elev-right'], ['Front wall elevation', 'elev-front']];

export const actions: Action[] = [
  { id: 'act:undo', label: 'Undo', group: 'Action', keywords: '⌘Z', keyLabel: '⌘Z', keys: [{ key: 'z', mod: true, shift: false }], where: ['header', 'palette', 'shortcut'], run: () => st().undo() },
  { id: 'act:redo', label: 'Redo', group: 'Action', keywords: '⇧⌘Z', keyLabel: '⇧⌘Z', keys: [{ key: 'z', mod: true, shift: true }], where: ['header', 'palette', 'shortcut'], run: () => st().redo() },
  { id: 'act:search', label: 'Search and run', group: 'Action', keyLabel: '⌘K', keys: [{ key: 'k', mod: true }], inFields: true, where: ['shortcut'], run: (c) => c.toggleSearch() },
  { id: 'act:keys', label: 'Keyboard shortcuts', group: 'Action', keywords: 'keys help cheat sheet hotkeys', keyLabel: '?', keys: [{ key: '?', mod: false }], where: ['shortcut', 'palette', 'menu'], hint: 'Every key, from the same list the buttons and menus use.', run: (c) => c.openDialog('keys') },
  { id: 'act:save', label: 'Save to Dropbox', group: 'Action', where: ['palette'], run: () => void saveToDropbox() },
  { id: 'act:file', label: 'Project file (copy, open, recovery copies)', group: 'Action', keywords: 'backup snapshot', where: ['header', 'palette'], run: (c) => c.openDialog('file') },
  { id: 'act:new', label: 'New job', group: 'Action', keywords: 'blank sample start', where: ['header', 'palette'], run: (c) => c.openDialog('new') },
  { id: 'act:present', label: 'Present to the client', group: 'Action', where: ['header', 'palette'], hint: 'The 3D and elevations, full screen, without the shop side.', run: () => st().setPresent(true) },
  { id: 'act:alt', label: 'New design alternative (a copy of this one)', group: 'Action', keywords: 'option version', where: ['palette'], run: () => { const n = window.prompt('Name the new alternative:'); if (n != null) st().commit((p) => addAlt(p, n)); } },
  { id: 'act:drawer-calc', label: 'Drawer box calculator', group: 'Action', keywords: 'dovetail order', where: ['palette'], run: (c) => c.openDialog('drawer') },
  // Design selection: the same keys as before, now listed
  // The context menu (W5) lists the 'context' ones that apply, in this order
  { id: 'sel:inspect', label: 'Show in the inspector', group: 'Selection', keywords: 'edit details settings', where: ['context', 'palette'], when: () => !!oneCab(), run: () => { const c = oneCab(); if (c) st().edit({ kind: 'cabinet', id: c.id }); } },
  { id: 'sel:duplicate', label: 'Duplicate', group: 'Selection', keyLabel: '⌘D', keys: [{ key: 'd', mod: true }], where: ['shortcut', 'context'], when: () => !!oneCab(), run: () => { const id = st().selectedId; if (id) st().duplicateCabinet(id); } },
  { id: 'sel:wall', label: 'Pick everything on this wall', group: 'Selection', keywords: 'run select all move together', where: ['context', 'palette'], when: () => { const c = oneCab(); return !!c && !c.island; }, run: () => { const c = oneCab(); if (c) st().selectWall(c.wall); } },
  // W9: the consultation exchange, from a room row of the outline or ⌘K (only with the feature on in Settings)
  { id: 'room:consultation', label: 'Consultation review…', group: 'Room', keywords: 'exchange visit measurements scans mobile ipad field', where: ['context'], when: () => useExchangeFlag.getState().on, hint: 'Opens this job’s consultation exchange in Clients, showing what the site visits recorded for this room.', run: () => { useConsult.getState().show(roomTarget.current); roomTarget.current = null; } },
  { id: 'act:consultation', label: 'Consultation review', group: 'Go to', keywords: 'exchange visit measurements scans mobile ipad field returns', where: ['palette'], when: () => useExchangeFlag.getState().on, hint: 'This job’s consultation exchange in Clients: room locations, issued revisions and site visits.', run: () => useConsult.getState().show(null) },
  { id: 'sel:elevation', label: 'Show this wall’s elevation', group: 'Selection', where: ['context', 'palette'], when: () => { const c = oneCab(); return !!c && !c.island; }, run: () => { const c = oneCab(); if (c) st().setView(`elev-${c.wall}` as ViewMode); } },
  { id: 'sel:hide', label: 'Hide in view', group: 'Selection', keywords: 'see past', keyLabel: 'H', keys: [{ key: 'h', mod: false, shift: false }], where: ['shortcut', 'context', 'palette'], when: anyInDesign, hint: 'Hides what is picked in the design view to see past it; Show hidden brings it back.', run: () => { const s = st(); for (const id of picked(s)) useNav.getState().hide(id); s.select(null); } },
  { id: 'view:show-hidden', label: 'Show hidden items', group: 'View', keywords: 'unhide reveal', where: ['context', 'palette'], when: () => inDesign() && useNav.getState().hidden.length > 0, run: () => { useNav.getState().showAll(); } },
  { id: 'sel:save-mine', label: 'Save to My cabinets…', group: 'Selection', keywords: 'library reuse custom', where: ['context', 'palette'], when: () => !!oneCab(), run: () => { const c = oneCab(); if (c) void saveToMine(c); } },
  { id: 'sel:delete', label: 'Delete', group: 'Selection', keyLabel: '⌫', keys: [{ key: 'delete', mod: 'any' }, { key: 'backspace', mod: 'any' }], where: ['shortcut', 'context'], when: oneInDesign, run: () => { const id = st().selectedId; if (id) st().removeCabinet(id); } },
  // Escape lets go of the selection first; with nothing picked it leaves focus mode
  { id: 'sel:clear', label: 'Deselect', group: 'Selection', keyLabel: 'Esc', keys: [{ key: 'escape', mod: 'any' }], keepDefault: true, where: ['shortcut'], when: () => anyInDesign() || (inDesign() && (!!st().editing || usePrefs.getState().focus)), run: () => { if (st().selectedId || st().editing) st().select(null); else usePrefs.getState().setPrefs({ focus: false }); } },
  ...workspaces.map(([label, mode, keywords]): Action => ({ id: `tab:${mode}`, label: `Go to ${label}`, group: 'Tab', keywords: keywords || undefined, where: ['palette'], run: () => st().setMode(mode) })),
  ...designViews.map(([label, v], i): Action => ({ id: `view:${v}`, label: `Show ${label}`, group: 'View', keyLabel: String(i + 1), keys: [{ key: String(i + 1), mod: false }], where: ['palette', 'toolbar', 'shortcut'], run: () => { st().setMode('design'); st().setView(v); } })),
  // The design toolbar and the view's corner (W2): single keys, only while Design is on screen
  { id: 'add:palette', label: 'Add to the design', group: 'Design', keywords: 'cabinet catalog island ladder room items furniture part', keyLabel: 'A', keys: [{ key: 'a', mod: false, shift: false }], when: inDesign, where: ['toolbar', 'palette', 'shortcut'], hint: 'The catalog, My cabinets, room items, furniture and parts.', run: () => { st().setMode('design'); setTimeout(() => useDesignUi.getState().setPop('add'), 0); } },
  { id: 'cam:frame', label: 'Frame selection', group: 'View', keywords: 'zoom fit', keyLabel: 'Z', keys: [{ key: 'z', mod: false, shift: false }], when: inDesign, where: ['toolbar', 'palette', 'shortcut', 'context'], hint: 'Fits what is picked, or the whole job, in the view.', run: () => { frameSelection(); } },
  // Panels and focus mode (W3): Design only, kept on this device
  { id: 'panel:outline', label: 'Show the outline', group: 'Layout', keywords: 'tree hierarchy rooms walls navigator', where: ['palette'], when: inDesign, run: () => showLeft('outline') },
  { id: 'panel:library', label: 'Show the library', group: 'Layout', keywords: 'catalog my cabinets components', where: ['palette'], when: inDesign, run: () => showLeft('library') },
  { id: 'panel:left', label: 'Show or hide the left panel', group: 'Layout', keywords: 'outline library catalog sidebar collapse', keyLabel: '[', keys: [{ key: '[', mod: false }], when: inDesign, where: ['toolbar', 'palette', 'shortcut'], run: () => togglePanel('left') },
  { id: 'panel:right', label: 'Show or hide the right panel', group: 'Layout', keywords: 'inspector cabinet collapse', keyLabel: ']', keys: [{ key: ']', mod: false }], when: inDesign, where: ['toolbar', 'palette', 'shortcut'], run: () => togglePanel('right') },
  { id: 'view:focus', label: 'Focus mode', group: 'Layout', keywords: 'full screen hide panels maximize', keyLabel: 'F', keys: [{ key: 'f', mod: false, shift: false }], when: inDesign, where: ['toolbar', 'palette', 'shortcut'], hint: 'Only the model and the tools; F or Esc comes back.', run: () => { st().setMode('design'); usePrefs.getState().setPrefs({ focus: !usePrefs.getState().focus }); } },
  { id: 'cam:reset', label: 'Reset view', group: 'View', keywords: 'camera home start', keyLabel: '⇧Z', keys: [{ key: 'z', mod: false, shift: true }], when: inDesign, where: ['toolbar', 'palette', 'shortcut'], hint: 'Back to the starting view.', run: () => useNav.getState().reset() },
];

/** Open the left panel at one of its pages. */
export function showLeft(tab: 'outline' | 'library' | 'shop') {
  st().setMode('design');
  usePrefs.getState().setPrefs({ leftTab: tab, leftOpen: true, focus: false });
}

/** The context menu's actions for what is picked now, in registry order. On a room row of the outline
 *  (`room` set), only the room actions (ids starting "room:"); elsewhere, never those. */
export const contextActions = (room: string | null = null): Action[] =>
  actions.filter((a) => a.where.includes('context') && a.id.startsWith('room:') === !!room && (!a.when || a.when()));

/** The room a room action applies to: the outline row it was opened on (set by the menu just before it runs). */
export const roomTarget: { current: string | null } = { current: null };

/** Open or close a design panel from what's on screen now (automatic or set). From focus mode, it comes back
 *  with just that panel. */
export function togglePanel(side: 'left' | 'right') {
  const p = usePrefs.getState();
  const w = typeof window === 'undefined' ? 1440 : window.innerWidth;
  if (p.focus) { p.setPrefs({ focus: false, leftOpen: side === 'left', rightOpen: side === 'right' }); return; }
  const now = fitPanels(panelLayout(p, w), w);
  p.setPrefs(side === 'left' ? { leftOpen: !now.leftOpen } : { rightOpen: !now.rightOpen });
}

const byId = new Map(actions.map((a) => [a.id, a]));
export const action = (id: string): Action => { const a = byId.get(id); if (!a) throw new Error(`No action ${id}`); return a; };

/** Whether keys are shown the Mac way (⌘, ⇧, ⌫) or spelled out (Ctrl+, Shift+, Delete). */
export const isMac = (): boolean => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return true;
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(n.userAgentData?.platform || n.platform || n.userAgent || '');
};
/** A key label as this device writes it: "⇧⌘Z" stays on a Mac, "Shift+Ctrl+Z" elsewhere. */
export function keyText(label: string, mac = isMac()): string {
  if (mac) return label;
  return label.replace(/⇧/g, 'Shift+').replace(/⌘/g, 'Ctrl+').replace(/⌫/g, 'Delete');
}

/** "Label (key)", then the hint: the one form every tooltip takes. */
export function tooltip(a: Action, label = a.label): string {
  return `${label}${a.keyLabel ? ` (${keyText(a.keyLabel)})` : ''}${a.hint ? ` · ${a.hint}` : ''}`;
}

/** Keys the app answers outside the action list (moving, picking, the outline), for the shortcut sheet. */
export const otherKeys: [string, string, string][] = [
  ['Selection', '← → ↑ ↓', 'Move what is picked 1/16" (1" with Shift held)'],
  ['Selection', '⇧click', 'Add to what is picked'],
  ['Selection', '⇧F10', 'Open the context menu for the focused row'],
  ['Outline', '↑ ↓ ← → Home End', 'Move through the outline; → opens a group, ← shuts it'],
  ['Outline', 'Enter', 'Pick the row; on a wall, show its elevation'],
];

/** The shortcut sheet: every listed key, grouped, in registry order (only ones that have a key). */
export function shortcutSheet(): { group: string; rows: { label: string; key: string }[] }[] {
  const out = new Map<string, { label: string; key: string }[]>();
  const add = (g: string, label: string, key: string) => { if (!out.has(g)) out.set(g, []); out.get(g)!.push({ label, key: keyText(key) }); };
  for (const a of actions) if (a.keyLabel && a.where.includes('shortcut')) add(a.group === 'Tab' ? 'Go to' : a.group, a.label, a.keyLabel);
  for (const [g, k, label] of otherKeys) add(g, label, k);
  return [...out].map(([group, rows]) => ({ group, rows }));
}

export interface KeyLike { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey?: boolean }
export function keyMatches(k: KeySpec, e: KeyLike): boolean {
  if (e.key.toLowerCase() !== k.key) return false;
  const mod = e.metaKey || e.ctrlKey;
  if (k.mod !== 'any' && mod !== k.mod) return false;
  if (k.mod === false && e.altKey) return false;
  return k.shift === undefined || e.shiftKey === k.shift;
}

/** The action a key press runs, if any: the first listed one whose key matches and that applies now. */
export function actionForKey(e: KeyLike, inField: boolean): Action | null {
  for (const a of actions) {
    if (!a.keys || (inField && !a.inFields)) continue;
    if (!a.keys.some((k) => keyMatches(k, e))) continue;
    // A matching key whose action doesn't apply is still that action's key: nothing else runs for it
    return !a.when || a.when() ? a : null;
  }
  return null;
}
