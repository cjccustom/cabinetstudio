// Frame: turn the camera to fit what's picked (or the whole job) without changing the angle. Used by the
// view's corner cluster, the Z key and the status bar's issue list. It only moves the camera: nothing in
// the project changes and nothing goes on the undo list.
import * as THREE from 'three';
import { live } from '../three/navigation';
import { footprint, type Footprint } from '../model/layout';
import { picked, useStore } from '../store';

/** The room-space box around some cabinets; null when there are none. */
export function boxOf(ids: string[] | null): Footprint | null {
  const { project } = useStore.getState();
  const cabs = ids ? project.cabinets.filter((c) => ids.includes(c.id)) : project.cabinets;
  if (!cabs.length) return null;
  const boxes = cabs.map((c) => footprint(project.room, c));
  return {
    x0: Math.min(...boxes.map((b) => b.x0)), x1: Math.max(...boxes.map((b) => b.x1)),
    y0: Math.min(...boxes.map((b) => b.y0)), y1: Math.max(...boxes.map((b) => b.y1)),
    z0: Math.min(...boxes.map((b) => b.z0)), z1: Math.max(...boxes.map((b) => b.z1)),
  };
}

/** Fit a box in the view, keeping the camera's direction. False when there is no live camera (2D fallback, walking). */
export function frameBox(b: Footprint, margin = 1.3): boolean {
  const c = live.controls, el = live.element;
  if (!c || !el) return false;
  const cam = c.object as THREE.PerspectiveCamera | THREE.OrthographicCamera;
  const center = new THREE.Vector3((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
  const r = Math.max(6, 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0)) * margin;
  if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
    const p = cam as THREE.PerspectiveCamera;
    const dir = p.position.clone().sub(c.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.5, 1);
    dir.normalize();
    const vfov = (p.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (el.clientWidth / Math.max(1, el.clientHeight)));
    const dist = r / Math.sin(Math.min(vfov, hfov) / 2);
    c.target.copy(center);
    p.position.copy(center).addScaledVector(dir, dist);
  } else {
    const o = cam as THREE.OrthographicCamera;
    const move = center.clone().sub(c.target);
    // Slide across the screen only: the camera's distance along its axis doesn't matter to an ortho view
    const fwd = new THREE.Vector3(); o.getWorldDirection(fwd);
    move.addScaledVector(fwd, -move.dot(fwd));
    o.position.add(move);
    c.target.add(move);
    o.zoom = Math.max(0.05, Math.min((o.right - o.left) / (2 * r), (o.top - o.bottom) / (2 * r)));
    o.updateProjectionMatrix();
  }
  c.update();
  return true;
}

/** Frame what's picked, else the whole job. */
export function frameSelection(): boolean {
  const s = useStore.getState();
  const ids = picked(s);
  const b = boxOf(ids.length ? ids : null);
  return b ? frameBox(b) : false;
}
