// How you get around the 3D and elevation views: zoom toward the cursor, pan with a drag
// (right or middle button, Shift-drag, or Pan mode), and on a trackpad, two-finger swipe to pan
// and pinch to zoom. The view buttons reach the live camera through here.
import * as THREE from 'three';
import { Box3 } from 'three';
import { composeShot } from '../model/renderLook';
import { create } from 'zustand';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

export type Pointer = 'mouse' | 'trackpad';
const load = <T extends string>(key: string, ok: T[], d: T): T => { try { const v = localStorage.getItem(key) as T; return ok.includes(v) ? v : d; } catch { return d; } };
const save = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* storage blocked */ } };

export const useNav = create<{
  mode: 'orbit' | 'pan';
  pointer: Pointer;
  /** Set once the pointer is chosen by hand, so it isn't guessed again. */
  pointerChosen: boolean;
  /** Bumped to put the camera back where each view starts. */
  resetKey: number;
  /** Standing in the room at eye height (3D view): drag to look, tap to walk. */
  walk: boolean;
  setWalk: (on: boolean) => void;
  /** Bumped to turn around while standing in the room. */
  turnKey: number;
  turnAround: () => void;
  /** Draw the coffered ceiling (it can hide the room from above). */
  ceiling: boolean;
  setCeiling: (on: boolean) => void;
  /** Show the cabinet lighting lit in the 3D view. */
  lights: boolean;
  setLights: (on: boolean) => void;
  /** Flat light gray instead of wood grain and finish colors, to see the build while editing. */
  plain: boolean;
  setPlain: (on: boolean) => void;
  /** A faux chimney drawn as its 2x4 framing (skins, trim and mouldings off), to see how it's built. */
  framing: boolean;
  setFraming: (on: boolean) => void;
  /** Hidden in the 3D view to see past them (this browser session only): items by id, and the walls. */
  hidden: string[];
  walls: boolean;
  hide: (id: string) => void;
  /** Bring back one hidden item (the outline's eye). */
  show: (id: string) => void;
  showAll: () => void;
  setWalls: (on: boolean) => void;
  /** Cabinets shown with their doors open and drawers out in the 3D view, or all of them. */
  open: string[];
  allOpen: boolean;
  /** Closed again by hand while all are open. */
  shut: string[];
  toggleOpen: (id: string) => void;
  setAllOpen: (on: boolean) => void;
  setMode: (m: 'orbit' | 'pan') => void;
  setPointer: (p: Pointer, byHand?: boolean) => void;
  reset: () => void;
}>((set) => ({
  mode: load('cabinet-studio.nav', ['orbit', 'pan'], 'orbit'),
  pointer: load('cabinet-studio.pointer', ['mouse', 'trackpad'], 'mouse'),
  pointerChosen: load('cabinet-studio.pointerChosen', ['yes', 'no'], 'no') === 'yes',
  resetKey: 0,
  walk: false,
  setWalk: (walk) => set((s) => ({ walk, resetKey: s.resetKey + 1 })),
  turnKey: 0,
  turnAround: () => set((s) => ({ turnKey: s.turnKey + 1 })),
  ceiling: load('cabinet-studio.ceiling', ['on', 'off'], 'on') === 'on',
  setCeiling: (on) => { save('cabinet-studio.ceiling', on ? 'on' : 'off'); set({ ceiling: on }); },
  lights: load('cabinet-studio.lights', ['on', 'off'], 'on') === 'on',
  setLights: (on) => { save('cabinet-studio.lights', on ? 'on' : 'off'); set({ lights: on }); },
  plain: false,
  setPlain: (plain) => set({ plain }),
  framing: false,
  setFraming: (framing) => set({ framing }),
  hidden: [],
  walls: true,
  hide: (id) => set((s) => ({ hidden: s.hidden.includes(id) ? s.hidden : [...s.hidden, id] })),
  show: (id) => set((s) => ({ hidden: s.hidden.filter((x) => x !== id) })),
  showAll: () => set({ hidden: [], walls: true }),
  setWalls: (walls) => set({ walls }),
  open: [],
  allOpen: false,
  shut: [],
  toggleOpen: (id) => set((s) => (s.allOpen
    ? { shut: s.shut.includes(id) ? s.shut.filter((x) => x !== id) : [...s.shut, id] }
    : { open: s.open.includes(id) ? s.open.filter((x) => x !== id) : [...s.open, id] })),
  setAllOpen: (allOpen) => set({ allOpen, open: [], shut: [] }),
  setMode: (mode) => { save('cabinet-studio.nav', mode); set({ mode }); },
  setPointer: (pointer, byHand = false) => {
    save('cabinet-studio.pointer', pointer);
    if (byHand) save('cabinet-studio.pointerChosen', 'yes');
    set((s) => ({ pointer, pointerChosen: s.pointerChosen || byHand }));
  },
  reset: () => set((s) => ({ resetKey: s.resetKey + 1 })),
}));

/** The live controls, for the view buttons outside the canvas. */
/** exporting: the 3D going out as a model, so everything the view hides by the camera's angle stays in. */
export const live: { controls: OrbitControlsImpl | null; element: HTMLElement | null; scene?: import('three').Scene | null; camera?: import('three').Camera | null; exporting?: boolean } = { controls: null, element: null, scene: null };

/** Slide the view by a number of screen pixels. */
export function panBy(dx: number, dy: number) {
  const c = live.controls, el = live.element;
  if (!c || !el) return;
  const cam = c.object as THREE.PerspectiveCamera | THREE.OrthographicCamera;
  cam.updateMatrix();
  let k: number;
  if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
    const p = cam as THREE.PerspectiveCamera;
    k = (2 * p.position.distanceTo(c.target) * Math.tan((p.fov / 2) * Math.PI / 180)) / el.clientHeight;
  } else {
    const o = cam as THREE.OrthographicCamera;
    k = (o.right - o.left) / o.zoom / el.clientWidth;
  }
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0).multiplyScalar(dx * k);
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1).multiplyScalar(-dy * k);
  const move = right.add(up);
  cam.position.add(move);
  c.target.add(move);
  c.update();
}

/** Zoom toward the middle of the view, for the + and − buttons. */
export function zoomStep(inward: boolean) {
  const c = live.controls;
  if (!c) return;
  const was = c.zoomToCursor;
  c.zoomToCursor = false;
  if (inward) c.dollyIn(1.25); else c.dollyOut(1.25);
  c.zoomToCursor = was;
}

/**
 * Wheel handling ahead of the controls: a trackpad's two-finger swipe pans, a pinch (which the
 * browser sends as a wheel with Ctrl held) zooms smoothly, and a mouse wheel zooms at the cursor.
 */
export function onWheel(e: WheelEvent) {
  const c = live.controls;
  if (!c) return;
  const nav = useNav.getState();
  if (e.ctrlKey) {
    c.zoomSpeed = Math.min(2, Math.max(0.05, Math.abs(e.deltaY) / 8));
    return;
  }
  // Only trackpads (and Magic Mice) scroll sideways; Shift+wheel is a mouse turned sideways
  if (!nav.pointerChosen && nav.pointer === 'mouse' && e.deltaX !== 0 && !e.shiftKey) nav.setPointer('trackpad');
  if (useNav.getState().pointer === 'trackpad') {
    e.preventDefault();
    e.stopImmediatePropagation();
    panBy(e.deltaX, e.deltaY);
    return;
  }
  c.zoomSpeed = Math.min(1.5, Math.max(0.2, Math.abs(e.deltaY) / 60));
}

/** For testing views: with #debug in the address, aim the camera from code (look(from, at), room inches). */
if (typeof window !== 'undefined' && window.location.hash.includes('debug')) {
  (window as unknown as { hideItem: (id: string) => void }).hideItem = (id) => useNav.getState().hide(id);
  (window as unknown as { look: (from: number[], at: number[]) => void }).look = (from, at) => {
    const c = live.controls;
    if (!c) return;
    c.object.position.set(from[0], from[1], from[2]);
    c.target.set(at[0], at[1], at[2]);
    c.update();
  };
}

/** Is this cabinet shown open? */
export const isOpenIn = (n: { allOpen: boolean; open: string[]; shut: string[] }, id: string) => (n.allOpen ? !n.shut.includes(id) : n.open.includes(id));

/**
 * Put the camera where a kind of shot stands (renderLook.composeShot), for the wall being looked at:
 * the camera's heading picks the wall, the cabinetry in view sets the frame, and the camera stays level
 * so verticals stay vertical, inside the room.
 */
export function composeView(kind: import('../model/renderLook').ShotKind): { ok: boolean; fits?: boolean } {
  const c = live.controls, sc = live.scene, cam = live.camera as THREE.PerspectiveCamera | undefined;
  if (!c || !sc || !cam || !cam.isPerspectiveCamera) return { ok: false };
  cam.updateMatrixWorld();
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const work = new Box3(), seen = new Box3(), room = new Box3(), ctr = new THREE.Vector3();
  let cabinetry = false;
  sc.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || !o.visible) return;
    const b = new Box3().setFromObject(m); room.union(b);
    // What the picture is of: the cabinetry, or the furniture standing in the room
    let furniture = false; for (let p: THREE.Object3D | null = m.parent; p && !furniture; p = p.parent) furniture = p.name === 'cjc-furniture';
    if (!m.name.startsWith('cjc-m:') && !furniture) return;
    if (!furniture) cabinetry = true;
    work.union(b);
    if (fr.containsPoint(b.getCenter(ctr))) seen.union(b);
  });
  const run = seen.isEmpty() ? work : seen;
  if (run.isEmpty()) return { ok: false };
  // The wall faced: the camera's heading, squared to the nearer axis
  const f = new THREE.Vector3(); cam.getWorldDirection(f);
  const a: 'x' | 'z' = Math.abs(f.x) > Math.abs(f.z) ? 'x' : 'z', b: 'x' | 'z' = a === 'x' ? 'z' : 'x';
  const sgn = Math.sign(f[a]) || 1;
  const wallA = sgn > 0 ? run.max[a] : run.min[a];
  const farA = sgn > 0 ? room.min[a] : room.max[a];
  const shot = composeShot(kind, { centerX: (run.min[b] + run.max[b]) / 2 - room.min[b], width: run.max[b] - run.min[b], height: run.max.y - run.min.y, bottom: Math.max(0, run.min.y - room.min.y), depth: cabinetry ? Math.min(26, run.max[a] - run.min[a]) : run.max[a] - run.min[a], free: !cabinetry }, { width: room.max[b] - room.min[b], depth: Math.abs(wallA - farA) }, cam.aspect);
  const toWorld = (p: [number, number, number]) => { const v = new THREE.Vector3(); v[b] = room.min[b] + p[0]; v.y = room.min.y + p[1]; v[a] = wallA - sgn * p[2]; return v; };
  cam.fov = shot.fov; cam.updateProjectionMatrix();
  cam.position.copy(toWorld(shot.pos));
  c.target.copy(toWorld(shot.target));
  c.update();
  return { ok: true, fits: shot.fits };
}
