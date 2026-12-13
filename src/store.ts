import { create } from 'zustand';
import type { Cabinet, Project, WallId, WallPanel } from './model/types';
import { cabinetFromPreset, defaultSettings, presets, sampleProject, uid } from './model/defaults';
import { findIssues, footprint, nextFreeOffset, shiftInRoom, wallAxes, wallLength } from './model/layout';
import { defaultCutlist, sheetPrice, sheetSize } from './model/cutlist';
import { setCustomDrawings } from './model/moldings';
import { crownFit } from './model/parts';
import { fileVersion, SCHEMA_VERSION } from './model/schema';
import { shrinkSnapshots, SNAP_EVERY, takeSnapshot } from './snapshots';
import { decideSave, draftFates, nextLineage, saveToken, writeSurvived, type SaveDecision } from './model/saveGuard';
import { completeInterrupted, indexedDbRegister, MARK_KEY, registerAvailable, releaseClaim } from './model/saveRegister';
import { holdWindowLock, openWindows, underSaveLock, webLocksAvailable } from './model/saveLock';
import { placeAssembly } from './model/assembly';
import { priceWentOut, stampCalc } from './model/quote';

export type ViewMode = '3d' | 'plan' | `elev-${WallId}`;

const STORAGE_KEY = 'cabinet-studio.project.v1';
/** The design last replaced by opening another one. */
export const BACKUP_KEY = 'cabinet-studio.replaced.v1';

/** The working copy this window last read or wrote (W9 stage 6: a newer copy from another window is never saved over). */
let known: string | null = null;
/** The latest work this window couldn't save because another window saved first. */
export const CONFLICT_KEY = 'cabinet-studio.unsaved-window.v1';

/** The tokens of the copies the working copy descends from, newest first (CS-660; saveGuard.nextLineage). */
export const LINEAGE_KEY = 'cabinet-studio.project.lineage';
const readLineage = (): string[] | null => {
  try { const v = JSON.parse(localStorage.getItem(LINEAGE_KEY) ?? 'null'); return Array.isArray(v) ? v.map(String) : null; } catch { return null; }
};

/** Write the working copy, its marker (the token the save register knows it by) and its lineage. */
function writeCopy(next: string) {
  const lineage = nextLineage(readLineage(), saveToken(known), saveToken(next)!);
  localStorage.setItem(STORAGE_KEY, next);
  try {
    localStorage.setItem(MARK_KEY, lineage[0]);
    localStorage.setItem(LINEAGE_KEY, JSON.stringify(lineage));
  } catch { /* full: the copy came first; marker and lineage only speed or check the next decision */ }
}

function loadSaved(): Project | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    known = raw;
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Fill in anything an older or hand-edited project file is missing. */
export function normalize(p: Project): Project {
  if (!p || !Array.isArray(p.cabinets) || !p.room) throw new Error('This doesn’t look like a Cabinet Studio project.');
  // Version 1 files were drawn with placeholder construction standards, not the shop's own.
  const settings = fileVersion(p) >= 2 ? { ...defaultSettings, ...p.settings } : { ...defaultSettings };
  // Rear brackets used to be a yes/no
  if (typeof (settings.tandemRearBrackets as unknown) === 'boolean') settings.tandemRearBrackets = 'overlay';
  // Older files stored flat/raised instead of Eagle's center panel code
  if ((p.settings as { doorPanel?: string } | undefined)?.doorPanel === 'raised' && !p.settings.centerPanel) settings.centerPanel = 'MDF-03';
  const sample = sampleProject();
  // Older blind corners stored one blind width (dead area + a 3" stile)
  const cabinets = p.cabinets.map((c) => {
    const b = c.blind as (Cabinet['blind'] & { width?: number }) | undefined;
    return b && b.dead == null ? { ...c, blind: { side: b.side, dead: Math.max(0, (b.width ?? 27) - 3), clearance: settings.blindClearance } } : c;
  });
  // Brought up to this schema; a file from a newer Cabinet Studio keeps its number (see schema.ts)
  const out: Project = { ...sample, ...p, projectId: p.projectId ?? uid('proj'), version: Math.max(SCHEMA_VERSION, fileVersion(p)), settings, cabinets, finishes: { ...sample.finishes, ...p.finishes } };
  // Countertops on inset fronts: measured from the face frame from now on; a job priced before keeps how it was drawn (CS-616)
  if (p.settings?.topFace == null) out.settings = { ...out.settings, topFace: priceWentOut(out) ? 'door' : 'face' };
  // The calculation versions the job is priced with, kept on it from now on (CS-611)
  const stamped = stampCalc(out);
  out.quote = stamped.quote;
  const base = defaultCutlist(out);
  const cl = p.cutlist;
  out.cutlist = cl
    ? { ...base, ...cl, options: { ...base.options, ...cl.options }, stock: cl.stock.map((st) => {
      // Prefinished birch rows saved as a nominal 96 × 48 are the shop's real 96-1/2 × 48-1/2 sheets
      const real = st.length === 96 && st.width === 48 ? { ...st, ...sheetSize(st.material) } : st;
      return real.price ? real : { ...real, price: sheetPrice(real.material) };
    }) }
    : base;
  return out;
}

export type Editing = { kind: 'cabinet' | 'panel'; id: string; tab?: string } | { kind: 'opening'; id: string; tab?: string } | { kind: 'ceiling' | 'ladder' | 'lights' | 'details'; tab?: string };

interface State {
  project: Project;
  selectedId: string | null;
  /** More than one cabinet picked (shift- or ⌘-click, or a whole wall): moved together. Holds selectedId too. */
  group: string[];
  /** Pick every cabinet on a wall. */
  selectWall: (wall: WallId) => void;
  /** Pick everything that runs up to the ceiling (within a few inches): what takes ceiling crown. */
  selectCeiling: () => void;
  /** Put a crown on everything picked, shortening each so its crown meets the ceiling. Returns how many were shortened. */
  crownGroup: (num: string | undefined) => number;
  /** Slide everything picked along its wall by `along`, and up or down by `up`. */
  moveGroup: (along: number, up?: number) => void;
  view: ViewMode;
  mode: 'design' | 'cutlist' | 'orders' | 'faceframe' | 'quote' | 'job' | 'render' | 'clients' | 'drawings' | 'parts' | 'furniture' | 'money' | 'dash' | 'biz' | 'settings';
  setMode: (m: State['mode']) => void;
  dragging: boolean;
  past: Project[];
  future: Project[];
  /** Change the project and record an undo step. */
  commit: (fn: (p: Project) => Project) => void;
  /** Change the project without an undo step (used mid-drag). */
  transient: (fn: (p: Project) => Project) => void;
  /** Record an undo step for the current state (used at drag start). */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null, add?: boolean) => void;
  /** A room element shown in the docked inspector (the ceiling, ladder, lighting, sections, an opening). A cabinet
   *  or panel is shown by selecting it instead, so `editing` is only ever one of those room elements (CS-654 W4). */
  editing: Editing | null;
  /** Show something in the docked inspector: double-click, or a room item from Add. A cabinet or panel is selected;
   *  `tab` (or the first section) is opened and scrolled to. */
  edit: (what: Editing | null) => void;
  /** The inspector section to open and scroll to, bumped by each `edit` so asking twice scrolls twice. */
  reveal: { section: string; n: number } | null;
  setView: (v: ViewMode) => void;
  /** The meeting screen (on the iPad, with the customer). Not saved. */
  meeting: boolean;
  setMeeting: (on: boolean) => void;
  /** Showing the customer: just the design, nothing to click or edit. Not saved. */
  present: boolean;
  setPresent: (on: boolean) => void;
  setDragging: (d: boolean) => void;
  addFromPreset: (presetId: string, wall: WallId) => void;
  updateCabinet: (id: string, patch: Partial<Cabinet>) => void;
  removeCabinet: (id: string) => void;
  duplicateCabinet: (id: string) => void;
  /** Put a saved cabinet on a wall, in its first open spot. */
  addSavedCabinet: (cab: Cabinet, wall: WallId) => void;
  /** Put a saved assembly on a wall at its saved width (or the width given), in the first free spot. Returns a problem when its rules don't allow that width. */
  addAssembly: (a: import('./model/assembly').Assembly, wall: WallId, width?: number) => string | null;
  loadProject: (p: Project) => void;
  addPanel: (panel: WallPanel) => void;
  updatePanel: (id: string, patch: Partial<WallPanel>) => void;
}

const HISTORY = 100;

/** The app's state, for modules that name its parts (the workspace shell reads `mode`). */
export type AppState = State;

export const useStore = create<State>((set, get) => ({
  project: loadSaved() ?? normalize(sampleProject()),
  selectedId: null,
  editing: null,
  present: false,
  meeting: false,
  setMeeting: (meeting) => set({ meeting, selectedId: null, editing: null }),
  setPresent: (present) => set(present ? { present, selectedId: null, group: [], editing: null } : { present }),
  reveal: null,
  edit: (editing) => {
    if (get().present) return;
    if (!editing) { set({ editing: null }); return; }
    const reveal = { section: editing.tab ?? (editing.kind === 'cabinet' ? 'size' : editing.kind), n: (get().reveal?.n ?? 0) + 1 };
    set(editing.kind === 'cabinet' || editing.kind === 'panel' ? { editing: null, selectedId: editing.id, group: [], reveal } : { editing, selectedId: null, group: [], reveal });
  },
  group: [],
  view: '3d',
  mode: (() => { try { const m = localStorage.getItem('cabinet-studio.mode'); return m === 'job' || m === 'money' || m === 'dash' || m === 'biz' || m === 'render' || m === 'clients' || m === 'drawings' || m === 'quote' || m === 'cutlist' || m === 'orders' || m === 'faceframe' || m === 'parts' || m === 'furniture' || m === 'settings' ? m : 'design'; } catch { return 'design'; } })(),
  setMode: (mode) => { try { localStorage.setItem('cabinet-studio.mode', mode); } catch { /* storage blocked */ } set({ mode }); },
  dragging: false,
  past: [],
  future: [],
  commit: (fn) => {
    const { project, past } = get();
    set({ project: fn(project), past: [...past.slice(-HISTORY), project], future: [] });
  },
  transient: (fn) => set({ project: fn(get().project) }),
  checkpoint: () => {
    const { project, past } = get();
    set({ past: [...past.slice(-HISTORY), project], future: [] });
  },
  undo: () => {
    const { past, project, future } = get();
    if (!past.length) return;
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future] });
  },
  redo: () => {
    const { past, project, future } = get();
    if (!future.length) return;
    set({ project: future[0], past: [...past, project], future: future.slice(1) });
  },
  select: (id, add) => {
    if (get().present) return;
    // Picking anything, or clicking away, also puts away a room element shown in the inspector
    if (!add || !id) { set({ selectedId: id, group: [], editing: null }); return; }
    // Shift- or ⌘-click adds a cabinet to what's picked, or takes it back out
    const { group, selectedId } = get();
    const now = group.length ? group : selectedId ? [selectedId] : [];
    const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    set({ group: next.length > 1 ? next : [], selectedId: next.includes(id) ? id : next[0] ?? null });
  },
  selectWall: (wall) => {
    // Islands stand out in the room; shift-click one to bring it along
    // Also anything set off another wall that stands against this one (a cabinet turned to face a
    // side room, its end at this wall)
    const { room, cabinets } = get().project;
    const touches = (c: Cabinet) => {
      const f = footprint(room, c);
      return wall === 'back' ? f.z0 < 0.5 : wall === 'front' ? f.z1 > room.depth - 0.5 : wall === 'left' ? f.x0 < 0.5 : f.x1 > room.width - 0.5;
    };
    const ids = cabinets.filter((c) => !c.island && (c.wall === wall || ((c.wallInset ?? 0) > 0 && touches(c)))).map((c) => c.id);
    set({ group: ids.length > 1 ? ids : [], selectedId: ids[0] ?? null });
  },
  selectCeiling: () => {
    const { room, cabinets } = get().project;
    const ids = cabinets.filter((c) => reachesCeiling(c, room.height)).map((c) => c.id);
    set({ group: ids.length > 1 ? ids : [], selectedId: ids[0] ?? null });
  },
  crownGroup: (num) => {
    const ids = picked(get());
    let cut = 0;
    get().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => {
      if (!ids.includes(c.id) || !takesCrown(c)) return c;
      const next = { ...c, crown: num };
      const f = num ? crownFit(next, p.settings, p.room.height) : null;
      if (f && f.over > 1e-3) { cut++; return { ...next, height: next.height - Math.ceil(f.over * 16) / 16 }; }
      return next;
    }) }));
    return cut;
  },
  moveGroup: (along, up = 0) => {
    const st = get();
    const ids = picked(st);
    // "Along" is along the run: the wall most of the group hangs on; every cabinet in the group
    // moves that same way in the room, including one standing off another wall (a plate cabinet
    // facing the dining room beside a fridge)
    const wall = runWall(st.project.cabinets.filter((c) => ids.includes(c.id)), st.selectedId);
    if (!wall) return;
    const [ax, az] = wallAxes[wall].along;
    st.commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (ids.includes(c.id) ? { ...c, ...shiftInRoom(c, along * ax, along * az), elevation: Math.max(0, c.elevation + up) } : c)) }));
  },
  setView: (view) => set({ view }),
  setDragging: (dragging) => set({ dragging }),
  addFromPreset: (presetId, wall) => {
    const preset = presets.find((p) => p.id === presetId)!;
    const { project } = get();
    let cab: Cabinet;
    if (preset.group === 'corner') {
      // Corner cabinets go in a corner: the left end of the wall if it's free, else the right
      const left = cabinetFromPreset(preset, wall, 0, project.cabinets);
      const fits = (c: Cabinet) => !findIssues(project.room, [...project.cabinets, c], project.settings).some((i) => i.cabinetId === c.id);
      const len = wallLength(project.room, wall);
      const right: Cabinet = {
        ...left, offset: len - left.width,
        ...(left.blind ? { blind: { ...left.blind, side: 'right' as const } } : {}),
        ...(left.corner ? { corner: { ...left.corner, side: 'right' as const } } : {}),
      };
      cab = fits(left) || !fits(right) ? left : right;
    } else if (preset.top?.island) {
      // An island goes in the middle of the room, facing the wall it's added to
      const across = wall === 'back' || wall === 'front' ? project.room.depth : project.room.width;
      cab = cabinetFromPreset(preset, wall, Math.round((wallLength(project.room, wall) - preset.width) / 2), project.cabinets);
      cab.wallInset = Math.max(0, Math.round(across / 2 - preset.depth / 2));
    } else {
      const offset = nextFreeOffset(project.room, project.cabinets, wall, preset.width, preset.elevation, preset.elevation + preset.height, preset.depth);
      cab = cabinetFromPreset(preset, wall, offset, project.cabinets);
    }
    get().commit((p) => ({ ...p, cabinets: [...p.cabinets, cab] }));
    set({ selectedId: cab.id });
  },
  updateCabinet: (id, patch) =>
    get().commit((p) => ({ ...p, cabinets: p.cabinets.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
  removeCabinet: (id) => {
    get().commit((p) => ({ ...p, cabinets: p.cabinets.filter((c) => c.id !== id), panels: (p.panels ?? []).filter((w) => w.id !== id) }));
    if (get().selectedId === id) set({ selectedId: null });
    const ed = get().editing;
    if (ed && (ed.kind === 'cabinet' || ed.kind === 'panel') && ed.id === id) set({ editing: null });
  },
  duplicateCabinet: (id) => {
    const { project } = get();
    const src = project.cabinets.find((c) => c.id === id);
    if (!src) return;
    const offset = nextFreeOffset(project.room, project.cabinets, src.wall, src.width, src.elevation, src.elevation + src.height, src.depth);
    const prefix = src.name.match(/^[A-Za-z]+/)?.[0] ?? 'C';
    let n = 1;
    while (project.cabinets.some((c) => c.name === `${prefix}${n}`)) n++;
    const copy: Cabinet = { ...src, asm: undefined, id: uid('cab'), name: `${prefix}${n}`, offset, rows: src.rows.map((r) => ({ ...r, id: uid('row') })) };
    get().commit((p) => ({ ...p, cabinets: [...p.cabinets, copy] }));
    set({ selectedId: copy.id });
  },
  addSavedCabinet: (src, wall) => {
    const { project } = get();
    const offset = nextFreeOffset(project.room, project.cabinets, wall, src.width, src.elevation, src.elevation + src.height, src.depth);
    const prefix = src.name.match(/^[A-Za-z]+/)?.[0] ?? 'C';
    let n = 1;
    while (project.cabinets.some((c) => c.name === `${prefix}${n}`)) n++;
    const copy: Cabinet = { ...structuredClone(src), asm: undefined, id: uid('cab'), name: `${prefix}${n}`, wall, offset, wallInset: src.island ? src.wallInset : undefined, rows: src.rows.map((r) => ({ ...structuredClone(r), id: uid('row') })) };
    get().commit((p) => ({ ...p, cabinets: [...p.cabinets, copy] }));
    set({ selectedId: copy.id });
  },
  addAssembly: (a, wall, width) => {
    const { project } = get();
    const w = width ?? a.width;
    const top = Math.max(...a.cabs.map((c) => c.elevation + c.height)), bottom = Math.min(...a.cabs.map((c) => c.elevation));
    const at = nextFreeOffset(project.room, project.cabinets, wall, w, bottom, top, Math.max(...a.cabs.map((c) => c.depth)));
    const r = placeAssembly(project, a, wall, at, w);
    if (!r.project) return r.problem ?? 'It couldn’t be placed.';
    get().commit(() => r.project!);
    set({ selectedId: r.ids![0], group: r.ids!.length > 1 ? r.ids! : [] });
    return null;
  },
  addPanel: (panel) => {
    get().commit((p) => ({ ...p, panels: [...(p.panels ?? []), panel] }));
    set({ selectedId: panel.id });
  },
  updatePanel: (id, patch) =>
    get().commit((p) => ({ ...p, panels: (p.panels ?? []).map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
  loadProject: (p) => {
    // Keep the design being replaced, in case it held work that never got saved anywhere
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), project: get().project })); } catch { /* storage blocked */ }
    takeSnapshot(get().project, 'Before opening another design');
    get().commit(() => normalize(p));
    set({ selectedId: null });
  },
}));

// Custom profile drawings travel with the design
setCustomDrawings(useStore.getState().project.profiles);
let lastSnap = Date.now();
useStore.subscribe((s, prev) => {
  if (s.project.profiles !== prev.project.profiles) setCustomDrawings(s.project.profiles);
  const dragEnded = prev.dragging && !s.dragging;
  if ((s.project === prev.project && !dragEnded) || s.dragging) return;
  requestSave(s.project);
});

// Saves run one at a time, latest first: a change made while one is being decided is saved next (CS-660).
let saving: Promise<void> = Promise.resolve();
let queued: Project | null = null;
let draining = false;
/** Bumped whenever a conflict is resolved, so a decision made before it doesn't reopen it. */
let resolution = 0;
function requestSave(project: Project) {
  queued = project;
  keepDraft(project);
  useLocalSave.setState({ pending: true });
  if (draining) return;
  draining = true;
  saving = saving.then(async () => {
    while (queued) { const p = queued; queued = null; inFlight = saveToken(JSON.stringify(p)); await saveOnce(p); inFlight = null; }
    draining = false;
    useLocalSave.setState({ pending: false });
  });
}
// Leaving the page (RC2): nothing is written to the shared copy here, because nothing can be awaited during unload
// and so the save can't be coordinated. Every change was already kept as this window's draft when it was made; the
// next window to start continues it when it builds on the stored copy, or keeps it as a recovery copy.
/** The token of the save being decided now, which a later draft also builds on. */
let inFlight: string | null = null;
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { try { localStorage.removeItem(ALIVE + windowId); } catch { /* blocked */ } });

/** Resolves once every save asked for so far has been decided (tests and the exchange apply wait on it). */
export const savesSettled = () => saving;

/** How long after a save without the register it is checked against the lineage (saveGuard.writeSurvived). */
const VERIFY_MS = 300;

/** Write next, making room among the recovery snapshots once if storage is full. Throws if it still can't. */
function writeWithRoom(next: string) {
  try { writeCopy(next); }
  catch { shrinkSnapshots(); writeCopy(next); }
}

/** Another window saved first: keep this window's work aside, never over the newer copy, and offer the choice. */
function refuse(project: Project) {
  const first = !useLocalSave.getState().blocked;
  try { localStorage.setItem(CONFLICT_KEY, JSON.stringify({ at: Date.now(), project })); } catch { /* full: the snapshot below still tries */ }
  if (first) takeSnapshot(project, 'This window’s changes, not saved: another window saved first');
  useLocalSave.setState({ elsewhere: true, blocked: true });
}

async function saveOnce(project: Project) {
  try {
    const next = JSON.stringify(project);
    const gen = resolution;
    let decision: SaveDecision | null = null;
    let viaRegister = false;
    if (registerAvailable()) {
      try {
        decision = await indexedDbRegister.claim(known, next, () => ({ stored: localStorage.getItem(STORAGE_KEY), marker: localStorage.getItem(MARK_KEY) }));
        viaRegister = true;
      } catch { /* IndexedDB refused (private window, storage blocked): the lock below */ }
    }
    if (!viaRegister && !webLocksAvailable()) {
      // Fail closed (RC2): with neither the register nor Web Locks, a write here could race another window's. The
      // shared copy stays the last good one; the change is kept as this window's draft (written in requestSave).
      useLocalSave.setState(draftToken === saveToken(next) ? { held: true } : { held: true, error: 'This browser isn’t letting Cabinet Studio keep the design on this device.' });
      return;
    }
    if (viaRegister && decision === 'write') {
      try { writeWithRoom(next); }
      catch (e) {
        // Not written after all: give the claim back so other windows aren't refused over a copy that isn't there
        await releaseClaim(next, known).catch(() => undefined);
        throw e;
      }
    }
    if (!viaRegister) {
      // Until the check after writing confirms it, this window's draft stays (startup recovery decides it)
      // Decide and write while holding the save lock, so no other window can read or write in between
      decision = (await underSaveLock(() => {
        const d = decideSave(localStorage.getItem(STORAGE_KEY), known, next);
        if (d === 'write') writeWithRoom(next);
        return { value: d, wrote: d === 'write' };
      })).value;
    }
    if (decision === 'conflict') {
      if (gen !== resolution) return; // the person resolved a conflict meanwhile: this refusal is out of date
      refuse(project);
      dropDraft(saveToken(next)); // kept by refuse() instead
      return;
    }
    known = next;
    if (viaRegister || decision === 'same') dropDraft(saveToken(next)); // the register committed it and the mirror holds it
    if (useLocalSave.getState().error || useLocalSave.getState().held) useLocalSave.setState({ error: '', held: false });
    useLocalSave.setState({ at: Date.now() });
    if (!viaRegister && decision === 'write') verifyLater(project, next, gen);
    // A recovery copy every ten minutes while it's being worked on
    if (Date.now() - lastSnap > SNAP_EVERY) { lastSnap = Date.now(); takeSnapshot(project, 'While working'); }
  } catch (e) {
    // Storage can be unavailable (private windows) or full; the session still works, but say so:
    // a reload would lose what isn't saved anywhere else
    useLocalSave.setState({ error: /quota/i.test(String((e as Error)?.name ?? '') + String((e as Error)?.message ?? '')) ? 'This device’s storage is full, so the design isn’t being kept here.' : 'This browser isn’t letting Cabinet Studio keep the design on this device.' });
  }
}

// Drafts (RC2): each change is kept under this window's own key, with the copies it builds on, until a coordinated
// save confirms it. Key prefix kept from the integration build, whose records (no `bases`) become recovery copies.
const UNCONFIRMED = 'cabinet-studio.unconfirmed.';
/** Where Web Locks can't say which windows are open: a heartbeat per window, removed when it closes. */
const ALIVE = 'cabinet-studio.alive.';
const BEAT_MS = 15_000, STALE_MS = 120_000;
const windowId = Math.random().toString(36).slice(2, 10);
const windowKey = UNCONFIRMED + windowId;
/** The token of the project this window's draft holds, if it has one. */
let draftToken: string | null = null;
function keepDraft(project: Project) {
  try {
    const json = JSON.stringify(project);
    const bases = [...new Set([inFlight, saveToken(known)])];
    localStorage.setItem(windowKey, `{"at":${Date.now()},"bases":${JSON.stringify(bases)},"project":${json}}`);
    draftToken = saveToken(json);
  } catch { draftToken = null; /* full or blocked: the shared copy and the in-memory design still stand */ }
}
/** Drop the draft once the copy it holds is saved (not when a later change has replaced it meanwhile). */
function dropDraft(saved: string | null) {
  if (!draftToken || draftToken !== saved) return;
  try { localStorage.removeItem(windowKey); draftToken = null; } catch { /* blocked */ }
}
if (typeof window !== 'undefined' && !holdWindowLock(windowId)) {
  const beat = () => { try { localStorage.setItem(ALIVE + windowId, String(Date.now())); } catch { /* blocked */ } };
  beat();
  setInterval(beat, BEAT_MS);
}

/** Without the register: check a moment later that the copy written survived, or was built on by a window that saw it. */
function verifyLater(project: Project, next: string, gen: number) {
  setTimeout(() => {
    if (gen !== resolution || known !== next) return; // resolved since, or saved again (that save is checked instead)
    let stored: string | null = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { return; }
    if (writeSurvived(saveToken(stored), readLineage(), saveToken(next)!)) { dropDraft(saveToken(next)); return; }
    refuse(project);
    dropDraft(saveToken(next)); // kept by refuse() instead
  }, VERIFY_MS);
}

// Startup recovery (RC2), before anything is changed here, in order: first a save the register committed but whose
// mirror was never written (completed inside a register transaction); then drafts left by windows that closed or
// stopped before their change was saved (saveGuard.draftFates). Once something changes here, the normal check rules.
async function recoverAtStart() {
  const loaded = known;
  const untouched = () => known === loaded && !useStore.getState().past.length;
  const showing = useStore.getState().project;
  if (registerAvailable()) {
    const content = await completeInterrupted((c) => { if (!untouched()) return false; writeCopy(c); return true; }).catch(() => null);
    if (content != null) {
      known = content;
      takeSnapshot(showing, 'Before completing a save interrupted in another window');
      useStore.setState({ project: normalize(JSON.parse(content) as Project), selectedId: null });
    }
  }
  const open = await openWindows();
  const now = Date.now();
  const live = (key: string) => {
    const id = key.slice(UNCONFIRMED.length);
    if (id === windowId) return true;
    if (open) return open.has(id);
    try { return now - Number(localStorage.getItem(ALIVE + id) ?? 0) < STALE_MS; } catch { return true; }
  };
  const before = known;
  const adopted = (await underSaveLock(() => {
    let take: Project | null = null;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const records: { key: string; raw: string }[] = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(UNCONFIRMED)) records.push({ key: k, raw: localStorage.getItem(k) ?? '' }); }
      const parsed = new Map<string, { at: number; bases?: (string | null)[]; project: Project }>();
      for (const r of records) { try { const v = JSON.parse(r.raw); if (v?.project) parsed.set(r.key, v); else localStorage.removeItem(r.key); } catch { localStorage.removeItem(r.key); } }
      const fates = draftFates([...parsed].map(([key, v]) => ({ key, at: Number(v.at) || 0, bases: v.bases, token: saveToken(JSON.stringify(v.project))! })), saveToken(stored), readLineage(), live);
      for (const [key, fate] of fates) {
        if (fate === 'live') continue;
        const v = parsed.get(key)!;
        if (fate === 'snapshot' || (fate === 'adopt' && !(untouched() && known === before))) takeSnapshot(v.project, 'A change from a window that closed before its save was confirmed');
        else if (fate === 'adopt') take = v.project;
        localStorage.removeItem(key);
        localStorage.removeItem(ALIVE + key.slice(UNCONFIRMED.length));
      }
    } catch { /* storage blocked: nothing to recover */ }
    return { value: take, wrote: false };
  })).value as Project | null;
  if (adopted && untouched()) {
    takeSnapshot(useStore.getState().project, 'Before continuing a change from a window that closed');
    useStore.setState({ project: normalize(adopted), selectedId: null }); // saved through the normal, coordinated path
  } else if (adopted) takeSnapshot(adopted, 'A change from a window that closed before its save was confirmed');
}
/** Settles once startup recovery has decided this device's copy (the artifact's saved copy is reconciled after it). */
export const startupRecovered: Promise<void> = typeof window !== 'undefined' ? recoverAtStart().catch(() => undefined) : Promise.resolve();
/** The working copy as this window last read or wrote it on this device (null when this device has none). */
export const savedCopy = () => known;

/** Whether the copy kept on this device is up to date: an error when the last change couldn't be kept;
 *  `elsewhere` when another window or tab of this browser saved the design over this one's (W8). */
export const useLocalSave = create<{ error: string; at: number; elsewhere: boolean; blocked: boolean; pending: boolean; held: boolean }>(() => ({ error: '', at: 0, elsewhere: false, blocked: false, pending: false, held: false }));

/** Resolve a save refused because another window saved first: keep this window's version (an explicit overwrite). */
export function keepThisWindow(): Promise<void> {
  resolution++;
  queued = null;
  saving = saving.then(async () => {
    const next = JSON.stringify(useStore.getState().project);
    let forced = false;
    if (registerAvailable()) forced = await indexedDbRegister.force(next).then(() => true, () => false);
    // Fail closed (RC2): without coordination even an explicit overwrite isn't written; the draft keeps it
    if (!forced && !webLocksAvailable()) { keepDraft(useStore.getState().project); useLocalSave.setState({ held: true }); return; }
    await underSaveLock(() => { writeCopy(next); return { value: undefined, wrote: true }; });
    dropDraft(saveToken(next));
    known = next;
    try { localStorage.removeItem(CONFLICT_KEY); } catch { /* blocked */ }
    useLocalSave.setState({ elsewhere: false, blocked: false, at: Date.now() });
  });
  return saving;
}

/** …or take the other window's newer copy. This window's version is kept as a recovery snapshot and as the replaced design. */
export function takeOtherWindow(): boolean {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  let other: Project;
  try { other = normalize(JSON.parse(raw)); } catch { return false; }
  takeSnapshot(useStore.getState().project, 'This window’s version, replaced by another window’s');
  resolution++;
  queued = null; // this window's unsaved versions are in the snapshot; none of them may be written now
  known = raw;
  useStore.getState().loadProject(other);
  useLocalSave.setState({ elsewhere: false, blocked: false });
  return true;
}

/** Whether this window may write the working copy now (no newer copy from another window). */
export const savesBlocked = () => useLocalSave.getState().blocked;

// The design on this device is one copy shared by every window: a save in another window replaces it. Say
// so here (the expense review refuses such saves outright; a design keeps working and warns instead).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && e.newValue != null && e.newValue !== JSON.stringify(useStore.getState().project)) useLocalSave.setState({ elsewhere: true });
  });
}

/** What's picked: the group when there is one, else the one selected cabinet. */
export function picked(st: { selectedId: string | null; group: string[] }): string[] {
  return st.group.length > 1 && st.selectedId && st.group.includes(st.selectedId) ? st.group : st.selectedId ? [st.selectedId] : [];
}

/**
 * The wall a group runs along: the one most of its cabinets hang on (a cabinet turned to face a side
 * room doesn't change it), or the selected cabinet's on a tie.
 */
export function runWall(cabs: Cabinet[], selectedId: string | null): WallId | null {
  if (!cabs.length) return null;
  const count = new Map<WallId, number>();
  for (const c of cabs) count.set(c.wall, (count.get(c.wall) ?? 0) + 1);
  const best = Math.max(...count.values());
  const lead = cabs.find((c) => c.id === selectedId);
  return lead && count.get(lead.wall) === best ? lead.wall : [...count].find(([, n]) => n === best)![0];
}

/** A cabinet standing off its wall (an island, or one turned to face another room) can move either way in the plan. */
export const freeStanding = (c: Cabinet) => !!c.island || (c.wallInset ?? 0) > 0;

/** Cabinets that carry a crown: uppers, talls and pilasters (not bases, shelves or mantels). */
export const takesCrown = (c: Cabinet) => c.kind === 'wall' || c.kind === 'tall' || c.kind === 'pilaster';

/** Runs up to the ceiling, or near enough that a crown would close the gap. */
export const reachesCeiling = (c: Cabinet, ceiling: number) => takesCrown(c) && !c.island && ceiling - (c.elevation + c.height) <= 4 + 1e-6;
