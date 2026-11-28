// A table or bench in 3D on paper: its parts (the same ones the 3D view and the cut list use) as shaded
// solids in the wood's color, seen from above at a three-quarter angle, from the front right or the
// front left. Exact to the design, unlike a rendering.
import type { TablePart } from '../model/tableParts';
import type { Frame } from './draw';

type V3 = [number, number, number];
const COS = Math.cos(Math.PI / 6), SIN = 0.5;

/** Lighten (amt > 0) or darken a hex color. */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The parts in iso (x along the length, y up, z toward the viewer, all centered), from the front right
 * or, mirrored, the front left; fitted into the frame with a floor shadow under it.
 */
export function furnitureIso(parts: TablePart[], f: Frame, wood: string, from: 'right' | 'left' = 'right'): string {
  const m = from === 'right' ? 1 : -1;
  const boxes = parts.flatMap((part) => part.boxes.map((b) => {
    // Mirrored for the left view: x flips, so the faces seen are the top, the front and the left end
    const x0 = m > 0 ? b.min[0] : -(b.min[0] + b.size[0]);
    return { part, raw: b, min: [x0, b.min[1], b.min[2]] as V3, max: [x0 + b.size[0], b.min[1] + b.size[1], b.min[2] + b.size[2]] as V3 };
  }));
  if (!boxes.length) return '';
  // Seen from the front right and above: x to the right goes up-right, z toward us goes down-right
  // The viewer is out at +x, +z and above: screen right is along x - z, and the nearer (bigger x + z) is lower
  const P = (q: V3): [number, number] => [(q[0] - q[2]) * COS, -q[1] + (q[0] + q[2]) * SIN];
  const pts = boxes.flatMap((b) => [b.min, b.max, [b.min[0], b.max[1], b.max[2]], [b.max[0], b.min[1], b.min[2]], [b.min[0], b.min[1], b.max[2]], [b.max[0], b.max[1], b.min[2]]] as V3[]).map(P);
  const ux0 = Math.min(...pts.map((q) => q[0])), ux1 = Math.max(...pts.map((q) => q[0]));
  const uy0 = Math.min(...pts.map((q) => q[1])), uy1 = Math.max(...pts.map((q) => q[1]));
  const k = Math.min((f.w - 0.3) / (ux1 - ux0), (f.h - 0.3) / (uy1 - uy0));
  const ox = f.x + (f.w - (ux1 - ux0) * k) / 2 - ux0 * k, oy = f.y + (f.h - (uy1 - uy0) * k) / 2 - uy0 * k;
  const S = (q: V3) => { const [a, b] = P(q); return `${(ox + a * k).toFixed(3)},${(oy + b * k).toFixed(3)}`; };
  const poly = (q: V3[], fill: string) => `<polygon points="${q.map(S).join(' ')}" fill="${fill}" stroke="#2b2b2b" stroke-width="0.006" stroke-linejoin="round"/>`;
  const out: string[] = [];
  // A soft shadow on the floor under the whole piece
  const xs = boxes.map((b) => [b.min[0], b.max[0]]).flat(), zs = boxes.map((b) => [b.min[2], b.max[2]]).flat();
  const [sx0, sx1, sz0, sz1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  out.push(`<polygon points="${([[sx0 - 2, 0, sz0], [sx1 + 4, 0, sz0], [sx1 + 4, 0, sz1 + 4], [sx0 - 2, 0, sz1 + 4]] as V3[]).map(S).join(' ')}" fill="#000" fill-opacity="0.07"/>`);
  // Far to near: the back, the left and the low pieces first
  // A box goes before another it's wholly behind (along x or z) or below; otherwise by how near its far corner is
  type B = typeof boxes[number];
  const e = 0.01;
  const behind = (a: B, c: B) => a.max[0] <= c.min[0] + e || a.max[2] <= c.min[2] + e || a.max[1] <= c.min[1] + e;
  const depth = (b: B) => b.min[0] + b.min[2] + b.min[1] * 0.01;
  const left = [...boxes].sort((a, c) => depth(a) - depth(c));
  const ordered: B[] = [];
  while (left.length) {
    // The first that nothing left must go before
    let i = left.findIndex((a) => !left.some((c) => c !== a && behind(c, a) && !behind(a, c)));
    if (i < 0) i = 0;
    ordered.push(left.splice(i, 1)[0]);
  }
  for (const b of ordered) {
    const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
    const col = b.part.role === 'cushion' ? '#9aa1a8' : wood;
    // A shaped part (a sabre or custom leg, an arched rail): its profile extruded through its thickness, as the 3D draws it
    if (b.part.sideProfile?.length) { out.push(...prism(b, col)); continue; }
    out.push(poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(col, 0.18)));
    out.push(poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], col));
    out.push(poly([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], shade(col, -0.22)));
  }
  return out.join('');

  function prism(b: B, col: string): string[] {
    const raw = b.raw, prof = b.part.sideProfile!;
    const [sx, , sz] = raw.size;
    const along = sx >= sz ? 0 : 2, span = along === 0 ? sx : sz;
    const [d0, d1] = along === 0 ? [raw.min[2], raw.min[2] + sz] : [raw.min[0], raw.min[0] + sx];
    const at = (u: number, v: number, d: number): V3 => {
      const a = (raw.mirror ? span - u : u) + (along === 0 ? raw.min[0] : raw.min[2]);
      const q: V3 = along === 0 ? [a, raw.min[1] + v, d] : [d, raw.min[1] + v, a];
      return m > 0 ? q : [-q[0], q[1], q[2]];
    };
    const near = (q: V3[]) => q.reduce((t, p) => t + p[0] + p[2] + p[1] * 0.4, 0) / q.length;
    const faces: { q: V3[]; fill: string }[] = [];
    const capA = prof.map(([u, v]) => at(u, v, d0)), capB = prof.map(([u, v]) => at(u, v, d1));
    const [far, front] = near(capA) < near(capB) ? [capA, capB] : [capB, capA];
    faces.push({ q: far, fill: shade(col, -0.22) });
    for (let i = 0; i < prof.length; i++) {
      const j = (i + 1) % prof.length;
      const [ua, va] = prof[i], [ub, vb] = prof[j];
      faces.push({ q: [at(ua, va, d0), at(ub, vb, d0), at(ub, vb, d1), at(ua, va, d1)], fill: Math.abs(vb - va) < Math.abs(ub - ua) * 0.5 ? shade(col, 0.18) : shade(col, -0.1) });
    }
    faces.push({ q: front, fill: col });
    const sides = faces.slice(1, -1).sort((a, c) => near(a.q) - near(c.q));
    // The curved sides without a seam at every segment (their own color as the edge), the two faces outlined
    const seamless = (q: V3[], fill: string) => `<polygon points="${q.map(S).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="0.004" stroke-linejoin="round"/>`;
    return [poly(faces[0].q, faces[0].fill), ...sides.map((f) => seamless(f.q, f.fill)), poly(faces[faces.length - 1].q, faces[faces.length - 1].fill)];
  }
}
