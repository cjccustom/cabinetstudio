// How the workspace is laid out on this device: panel widths, which panels are open, focus mode, which
// inspector sections are open, the last stage of each workspace, the add palette's category and whether the
// quote total shows in the status bar. Kept in this browser only, never in the project file, so a project
// opens the same everywhere. A bad, old or hand-edited value falls back to the default for that field alone.
import { create } from 'zustand';

export const PREFS_KEY = 'cabinet-studio.workspace.v1';
/** Before the workspace preferences existed, "show every setting in the sidebar" had its own key. */
export const LEGACY_SIDEBAR_ALL = 'cabinet-studio.sidebarAll';

export interface WorkspacePrefs {
  version: 1;
  leftWidth: number;
  rightWidth: number;
  leftOpen: boolean;
  rightOpen: boolean;
  focus: boolean;
  /** Inspector sections by id: true open, false closed; a missing id uses the section's own default. */
  sections: Record<string, boolean>;
  /** The stage or sub-page last shown in each workspace, by workspace id. */
  lastStage: Record<string, string>;
  addCategory: string;
  /** The live quote total in the design status bar (owner decision D4: on, hidden in Present and Meeting). */
  showPrice: boolean;
  /** Every cabinet setting in the sidebar (today's checkbox), until the one inspector replaces it. */
  sidebarAll: boolean;
}

export const LIMITS = { left: [200, 360], right: [280, 440] } as const;

export const defaultPrefs: WorkspacePrefs = {
  version: 1, leftWidth: 248, rightWidth: 316, leftOpen: true, rightOpen: true, focus: false,
  sections: {}, lastStage: {}, addCategory: 'base', showPrice: true, sidebarAll: false,
};

const clamp = (v: unknown, [lo, hi]: readonly [number, number], d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const id = /^[a-z0-9:_-]{1,40}$/i;
function record<T>(v: unknown, ok: (x: unknown) => x is T): Record<string, T> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, T> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 200)) if (id.test(k) && ok(x)) out[k] = x;
  return out;
}
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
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
    leftWidth: clamp(v.leftWidth, LIMITS.left, d.leftWidth),
    rightWidth: clamp(v.rightWidth, LIMITS.right, d.rightWidth),
    leftOpen: bool(v.leftOpen, d.leftOpen),
    rightOpen: bool(v.rightOpen, d.rightOpen),
    focus: bool(v.focus, d.focus),
    sections: record(v.sections, isBool),
    lastStage: record(v.lastStage, isId),
    addCategory: isId(v.addCategory) ? v.addCategory : d.addCategory,
    showPrice: bool(v.showPrice, d.showPrice),
    sidebarAll: bool(v.sidebarAll, legacySidebarAll === '1'),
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
  sections: s.sections, lastStage: s.lastStage, addCategory: s.addCategory, showPrice: s.showPrice, sidebarAll: s.sidebarAll,
});

export const usePrefs = create<PrefsStore>((set, get) => ({
  ...load(),
  setPrefs: (patch) => { const next = parsePrefs(JSON.stringify({ ...pick(get()), ...patch })); set(next); save(next); },
  setSection: (sectionId, open) => get().setPrefs({ sections: { ...get().sections, [sectionId]: open } }),
  resetPrefs: () => { set({ ...defaultPrefs }); save({ ...defaultPrefs }); },
}));
