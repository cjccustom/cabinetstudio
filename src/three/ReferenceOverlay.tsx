// W9 stage 4: the reference scan drawn over the design, read-only, in plan and 3D. Lines only (no surfaces, so
// it never hides the design), in the design's inches, from Codex's normalised capture placed by the explicit
// alignment (src/exchange/reference.ts). Unresolved geometry is dashed in its own colour. Never shown while
// presenting, and left out of renders and model exports (the group is named REFERENCE_GROUP; see hideReference).
import { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type { ViewMode } from '../store';
import { useStore } from '../store';
import { useConsult } from '../ui/consult';
import { useReference } from '../ui/useReference';
import type { P3, RefFeature } from '../exchange/reference';

import { REFERENCE_GROUP } from './referenceName';
export { REFERENCE_GROUP };

/** Hide the reference overlay for a render or an export; returns the function that puts it back. */
export function hideReference(scene: THREE.Object3D): () => void {
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => { if (o.name === REFERENCE_GROUP && o.visible) { hidden.push(o); o.visible = false; } });
  return () => hidden.forEach((o) => { o.visible = true; });
}

const COLORS = { wall: '#0e7490', door: '#c2410c', window: '#c2410c', opening: '#c2410c', floor: '#64748b', object: '#64748b', ceiling: '#64748b', unresolved: '#be185d' };

function Segments({ points, color, dashed }: { points: P3[]; color: string; dashed: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)));
    return g;
  }, [points]);
  const ref = (l: THREE.LineSegments | null) => { if (l && dashed) l.computeLineDistances(); };
  return (
    <lineSegments ref={ref} geometry={geo} renderOrder={10}>
      {dashed
        ? <lineDashedMaterial color={color} dashSize={4} gapSize={3} depthTest={false} transparent opacity={0.95} />
        : <lineBasicMaterial color={color} depthTest={false} transparent opacity={0.95} />}
    </lineSegments>
  );
}

/** Pairs of points for a feature's outline: in plan, its footprint lifted above the room; in 3D, as captured. */
function segmentsOf(f: RefFeature, plan: boolean, lift: number): P3[] {
  let pts = f.outline;
  if (plan) {
    // Walls and openings stand in their plane: their footprint is the bottom edge
    pts = f.kind === 'floor' || f.kind === 'object' ? pts : pts.slice(0, 2);
    pts = pts.map(([x, , z]) => [x, lift, z]);
  }
  const out: P3[] = [];
  const n = pts.length;
  const closed = f.closed && n > 2;
  for (let i = 0; i < (closed ? n : n - 1); i++) out.push(pts[i], pts[(i + 1) % n]);
  return out;
}

export function ReferenceOverlay({ view }: { view: ViewMode }) {
  const ref = useReference();
  const show = useConsult((c) => c.reference.show);
  const present = useStore((s) => s.present);
  const height = useStore((s) => s.project.room.height);
  if (present || !show || ref.state !== 'ready' || !ref.overlay || (view !== 'plan' && view !== '3d')) return null;
  const o = ref.overlay;
  const plan = view === 'plan';
  const lift = height + 6;
  const est = (s: string) => o.estimates.find((e) => e.subject === s);
  const xs = o.features.filter((f) => f.kind === 'wall').flatMap((f) => f.outline.map((p) => p[0]));
  const zs = o.features.filter((f) => f.kind === 'wall').flatMap((f) => f.outline.map((p) => p[2]));
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return (
    <group name={REFERENCE_GROUP} userData={{ reference: true, revision: o.revision.revisionID }}>
      {o.features.map((f) => (
        <Segments key={f.id} points={segmentsOf(f, plan, lift)} color={f.unresolved ? COLORS.unresolved : COLORS[f.kind]} dashed={!!f.unresolved || f.kind === 'floor'} />
      ))}
      {plan && est('width') && (
        <Html position={[(x0 + x1) / 2, lift, z0 - 10]} center className="ref-label" zIndexRange={[5, 0]}>≈{est('width')!.estimate.toFixed(1)}″ scan · estimated</Html>
      )}
      {plan && est('depth') && (
        <Html position={[x0 - 12, lift, (z0 + z1) / 2]} center className="ref-label" zIndexRange={[5, 0]}>≈{est('depth')!.estimate.toFixed(1)}″</Html>
      )}
    </group>
  );
}
