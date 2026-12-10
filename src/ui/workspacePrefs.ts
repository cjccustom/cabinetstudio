// How the workspace is laid out on this device: panel widths, which panels are open, focus mode, which
// inspector sections are open, the last stage of each workspace, the add palette's category and whether the
// quote total shows in the status bar; the left panel's page, which outline rows are open and where the library
// adds (W5). Kept in this browser only, never in the project file, so a project
// opens the same everywhere. A bad, old or hand-edited value falls back to the default for that field alone.
import { create } from 'zustand';

export const PREFS_KEY = 'cabinet-studio.workspace.v1';
/** Before the workspace preferences existed, "show every setting in the sidebar" had its own key. */
export const LEGACY_SIDEBAR_ALL = 'cabinet-studio.sidebarAll';

export interface WorkspacePrefs {
  version: 1;
  /** Panel widths in px; null follows the window size (see `autoLayout`) until a divider is dragged. */
  leftWidth: number | null;
  rightWidth: number | null;
  /** Panels open or closed; null follows the window size (the outline folds away below 1280 px). */
  leftOpen: boolean | null;
  rightOpen: boolean | null;
  focus: boolean;
  /** Inspector sections by id: true open, false closed; a missing id uses the section's own default. */
  sections: Record<string, boolean>;
  /** The stage or sub-page last shown in each workspace, by workspace id. */
  lastStage: Record<string, string>;
  addCategory: string;
  /** Catalog ids added last from the Add palette, newest first (its Recent list). */
  recent: string[];
  /** The live quote total in the design status bar (owner decision D4: on, hidden in Present and Meeting). */
  showPrice: boolean;
  /** Every cabinet setting in the sidebar (today's checkbox), until the one inspector replaces it. */
  sidebarAll: boolean;
  /** The Design left panel's page (W5): the outline, the library, or shop standards. */
  leftTab: LeftTab;
  /** Outline rows by key: true open, false shut; a missing key uses the row's default (W5). */
  outline: Record<string, boolean>;
  /** Where the library adds a catalog cabinet: a wall, or the wall in view ('auto'). */
  libWall: 'auto' | 'back' | 'left' | 'right' | 'front';
}
export type LeftTab = 'outline' | 'library' | 'shop';
const leftTabs: LeftTab[] = ['outline', 'library', 'shop'];
const libWalls = ['auto', 'back', 'left', 'right', 'front'] as const;

export const LIMITS = { left: [200, 360], right: [280, 440] } as const;

export const defaultPrefs: WorkspacePrefs = {
  version: 1, leftWidth: null, rightWidth: null, leftOpen: null, rightOpen: null, focus: false,
  sections: {}, lastStage: {}, addCategory: 'recent', recent: [], showPrice: true, sidebarAll: false,
  leftTab: 'outline', outline: {}, libWall: 'auto',
};

/** The panels when the person hasn't set them, by window width (PROPOSED-WORKSPACE.md, "Panels"). */
export function autoLayout(width: number): { left: number; right: number; leftOpen: boolean; rightOpen: boolean } {
  if (width >= 1440) return { left: 248, right: 316, leftOpen: true, rightOpen: true };
  if (width >= 1280) return { left: 232, right: 300, leftOpen: true, rightOpen: true };
  return { left: 232, right: 300, leftOpen: false, rightOpen: true };
}

/** What the panels are on this window: the person's choice where they made one, else the automatic one. */
export function panelLayout(p: Pick<WorkspacePrefs, 'leftWidth' | 'rightWidth' | 'leftOpen' | 'rightOpen' | 'focus'>, width: number) {
  const a = autoLayout(width);
  const leftOpen = !p.focus && (p.leftOpen ?? a.leftOpen);
  const rightOpen = !p.focus && (p.rightOpen ?? a.rightOpen);
  return { left: p.leftWidth ?? a.left, right: p.rightWidth ?? a.right, leftOpen, rightOpen };
}

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const id = /^[a-z0-9:_-]{1,40}$/i;
function record<T>(v: unknown, ok: (x: unknown) => x is T): Record<string, T> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, T> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 200)) if (id.test(k) && ok(x)) out[k] = x;
  return out;
}
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
const width = (v: unknown, [lo, hi]: readonly [number, number]) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null);
const maybe = (v: unknown) => (typeof v === 'boolean' ? v : null);
const isId = (x: unknown): x is string => typeof x === 'string' && id.test(x);

/** Reads stored preferences field by field. `legacySidebarAll` is the old key's value, used only when the new
 *  preferences don't say. Never throws. */
export function parsePrefs(raw: string | null, legacySidebarAll: string | null = null): WorkspacePrefs {
  let v: Record<string, unknown> = {};
  try { const p = raw ? JSON.parse(raw) : null; if (p && typeof p === 'object' && !Array.isArray(p)) v = p; } catch { /* default */ }
  // A later version this build doesn't know: keep the defaults rather than guess at its fields
  if (v.version !== undefined && v.version !== 1) v = {};
  const d = defaultPrefs;
  return {
    version: 1,
    leftWidth: width(v.leftWidth, LIMITS.left),
    rightWidth: width(v.rightWidth, LIMITS.right),
    leftOpen: maybe(v.leftOpen),
    rightOpen: maybe(v.rightOpen),
    focus: bool(v.focus, d.focus),
    sections: record(v.sections, isBool),
    lastStage: record(v.lastStage, isId),
    addCategory: isId(v.addCategory) ? v.addCategory : d.addCategory,
    recent: Array.isArray(v.recent) ? [...new Set(v.recent.filter(isId))].slice(0, 8) : [],
    showPrice: bool(v.showPrice, d.showPrice),
    sidebarAll: bool(v.sidebarAll, legacySidebarAll === '1'),
    leftTab: leftTabs.includes(v.leftTab as LeftTab) ? (v.leftTab as LeftTab) : d.leftTab,
    outline: record(v.outline, isBool),
    libWall: (libWalls as readonly unknown[]).includes(v.libWall) ? (v.libWall as WorkspacePrefs['libWall']) : d.libWall,
  };
}

function load(): WorkspacePrefs {
  try { return parsePrefs(localStorage.getItem(PREFS_KEY), localStorage.getItem(LEGACY_SIDEBAR_ALL)); } catch { return { ...defaultPrefs }; }
}
function save(p: WorkspacePrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* storage blocked: this session only */ }
}

interface PrefsStore extends WorkspacePrefs {
  /** Changes some fields; each is checked the same way as a stored value. */
  setPrefs: (patch: Partial<Omit<WorkspacePrefs, 'version'>>) => void;
  setSection: (sectionId: string, open: boolean) => void;
  /** "Reset layout": back to the defaults on this device. */
  resetPrefs: () => void;
}

const pick = (s: PrefsStore): WorkspacePrefs => ({
  version: 1, leftWidth: s.leftWidth, rightWidth: s.rightWidth, leftOpen: s.leftOpen, rightOpen: s.rightOpen, focus: s.focus,
  sections: s.sections, lastStage: s.lastStage, addCategory: s.addCategory, recent: s.recent, showPrice: s.showPrice, sidebarAll: s.sidebarAll,
  leftTab: s.leftTab, outline: s.outline, libWall: s.libWall,
});

export const usePrefs = create<PrefsStore>((set, get) => ({
  ...load(),
  setPrefs: (patch) => { const next = parsePrefs(JSON.stringify({ ...pick(get()), ...patch })); set(next); save(next); },
  setSection: (sectionId, open) => get().setPrefs({ sections: { ...get().sections, [sectionId]: open } }),
  resetPrefs: () => { set({ ...defaultPrefs }); save({ ...defaultPrefs }); },
}));

/** The narrowest the design view gets before the panels give way. */
export const MIN_STAGE = 420;
const RAIL = 48;

/**
 * The panels as they fit this window: if the two panels would squeeze the view under MIN_STAGE, the outline
 * narrows first, then the inspector, each down to its smallest width; if that still isn't enough the
 * outline folds away. On a phone or iPad portrait (≤ 860 px) the panels stack under the view instead.
 */
export function fitPanels(l: ReturnType<typeof panelLayout>, width: number): ReturnType<typeof panelLayout> {
  if (width <= 860) return l;
  let { left, right, leftOpen } = l;
  const room = () => width - RAIL - MIN_STAGE - (leftOpen ? left : 0) - (l.rightOpen ? right : 0);
  if (room() < 0 && leftOpen) left = Math.max(LIMITS.left[0], left + room());
  if (room() < 0 && l.rightOpen) right = Math.max(LIMITS.right[0], right + room());
  if (room() < 0 && leftOpen) leftOpen = false;
  return { ...l, left, right, leftOpen };
}
