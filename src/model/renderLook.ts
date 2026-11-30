// How finishes look in a photograph of the design: physically based values for the path tracer and the
// clean render (the live 3D view keeps its lighter, faster look). Paint by its sheen, with the clear
// layer a higher sheen shows; stain grade under its topcoat (matte, satin, semi-gloss), and each
// part's grain shifted and turned a little so neighboring parts don't repeat; metals by their real
// color and polish (brass polished, satin or unlacquered and darkening, nickel, chrome, stainless,
// black, bronze, copper); glass clear, seeded, reeded, frosted or mirrored; lamps by color temperature.
// Also the render presets (fast preview to print), sized to the device's memory, and how to compose a
// camera shot. Pure functions: nothing here draws.

/* ---------- Paint and stain ---------- */

export interface SurfaceLook { roughness: number; metalness: number; clearcoat: number; clearcoatRoughness: number; /** Soft sheen at grazing angles (velvety flat paint). */ sheen?: number; specularIntensity?: number }

/** Paint by sheen: flat scatters light; satin and up show a thin clear layer that catches the light at an angle. */
export function paintLook(sheen: string | undefined): SurfaceLook {
  switch ((sheen ?? '').toLowerCase()) {
    case 'flat': return { roughness: 0.94, metalness: 0, clearcoat: 0, clearcoatRoughness: 0, sheen: 0.15, specularIntensity: 0.3 };
    case 'matte': return { roughness: 0.86, metalness: 0, clearcoat: 0, clearcoatRoughness: 0, sheen: 0.1, specularIntensity: 0.4 };
    case 'eggshell': return { roughness: 0.7, metalness: 0, clearcoat: 0.08, clearcoatRoughness: 0.55, specularIntensity: 0.5 };
    case 'pearl': return { roughness: 0.6, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.42, specularIntensity: 0.55 };
    case 'satin': return { roughness: 0.52, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.32, specularIntensity: 0.6 };
    case 'semi-gloss': return { roughness: 0.3, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.14, specularIntensity: 0.8 };
    case 'gloss': return { roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1 };
    default: return { roughness: 0.6, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.42, specularIntensity: 0.55 };
  }
}

export type Topcoat = 'oil' | 'matte' | 'satin' | 'semi-gloss';
/** Stain grade under its clear topcoat: the wood stays a little rough under it (the pores), the coat is smooth. */
export function stainLook(topcoat: Topcoat = 'satin'): SurfaceLook {
  switch (topcoat) {
    case 'oil': return { roughness: 0.62, metalness: 0, clearcoat: 0.05, clearcoatRoughness: 0.6, specularIntensity: 0.45 };
    case 'matte': return { roughness: 0.58, metalness: 0, clearcoat: 0.2, clearcoatRoughness: 0.45, specularIntensity: 0.5 };
    case 'satin': return { roughness: 0.55, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.28, specularIntensity: 0.55 };
    case 'semi-gloss': return { roughness: 0.5, metalness: 0, clearcoat: 0.75, clearcoatRoughness: 0.12, specularIntensity: 0.6 };
  }
}

/** A small, repeatable variation for each part's grain (by the part's key): where its board was cut from, a hair of run-out, a little color. */
export function grainVariation(key: string): { offsetU: number; offsetV: number; rotate: number; tint: number } {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const r = (k: number) => (((h >>> (k * 5)) & 1023) / 1023);
  return { offsetU: r(0), offsetV: r(1), rotate: (r(2) - 0.5) * 0.035, tint: 1 + (r(3) - 0.5) * 0.08 };
}

/* ---------- Metals ---------- */

export type MetalFinish = 'nickel' | 'polished-nickel' | 'chrome' | 'stainless' | 'black' | 'brass' | 'satin-brass' | 'polished-brass' | 'unlacquered-brass' | 'bronze' | 'copper';
export const metalFinishes: { v: MetalFinish; label: string }[] = [
  { v: 'nickel', label: 'Satin nickel' }, { v: 'polished-nickel', label: 'Polished nickel' }, { v: 'chrome', label: 'Polished chrome' }, { v: 'stainless', label: 'Brushed stainless' },
  { v: 'black', label: 'Matte black' }, { v: 'brass', label: 'Brass' }, { v: 'satin-brass', label: 'Satin brass' }, { v: 'polished-brass', label: 'Polished brass' },
  { v: 'unlacquered-brass', label: 'Unlacquered (living) brass' }, { v: 'bronze', label: 'Oil-rubbed bronze' }, { v: 'copper', label: 'Copper' },
];
/**
 * A metal's look. In a photo, metals are fully metallic with their real reflectance color; in the live
 * view, where the room's reflections are soft, they're kept part metallic so they don't go dark.
 */
export function metalLook(finish: string | undefined, mode: 'photo' | 'live' = 'photo'): { color: string; metalness: number; roughness: number } {
  const photo: Record<MetalFinish, { color: string; roughness: number }> = {
    nickel: { color: '#c9c4b8', roughness: 0.32 }, 'polished-nickel': { color: '#d6d0c2', roughness: 0.08 }, chrome: { color: '#dfe1e4', roughness: 0.04 },
    stainless: { color: '#c6c8cb', roughness: 0.28 }, black: { color: '#1b1b1c', roughness: 0.55 }, brass: { color: '#d8b56a', roughness: 0.22 },
    'satin-brass': { color: '#cfae6b', roughness: 0.38 }, 'polished-brass': { color: '#e3c27a', roughness: 0.06 }, 'unlacquered-brass': { color: '#b99a5c', roughness: 0.42 },
    bronze: { color: '#5a4030', roughness: 0.5 }, copper: { color: '#d39a73', roughness: 0.25 },
  };
  const m = photo[(finish as MetalFinish) in photo ? (finish as MetalFinish) : 'nickel'];
  if (mode === 'photo') return { color: m.color, metalness: finish === 'black' ? 0.3 : 1, roughness: m.roughness };
  // Live: the old, part-metallic look, so the soft room reflections don't leave metal dark
  return { color: m.color, metalness: finish === 'black' ? 0.35 : 0.5, roughness: Math.max(0.22, m.roughness) };
}

/* ---------- Glass ---------- */

export type GlassKind = 'clear' | 'seeded' | 'reeded' | 'frosted' | 'mirror';
export const glassKinds: { v: GlassKind; label: string }[] = [{ v: 'clear', label: 'Clear' }, { v: 'seeded', label: 'Seeded (bubbles)' }, { v: 'reeded', label: 'Reeded (fluted)' }, { v: 'frosted', label: 'Frosted (acid-etched)' }, { v: 'mirror', label: 'Mirror' }];
export function glassLook(kind: GlassKind = 'clear'): { transmission: number; roughness: number; ior: number; thickness: number; metalness: number; color: string } {
  switch (kind) {
    case 'mirror': return { transmission: 0, roughness: 0.02, ior: 1.5, thickness: 0, metalness: 1, color: '#e9ecee' };
    case 'frosted': return { transmission: 0.9, roughness: 0.55, ior: 1.5, thickness: 0.15, metalness: 0, color: '#f2f5f5' };
    case 'reeded': return { transmission: 0.95, roughness: 0.18, ior: 1.5, thickness: 0.2, metalness: 0, color: '#eef4f3' };
    case 'seeded': return { transmission: 0.97, roughness: 0.08, ior: 1.5, thickness: 0.15, metalness: 0, color: '#eef5f2' };
    default: return { transmission: 1, roughness: 0.02, ior: 1.5, thickness: 0.15, metalness: 0, color: '#f4f8f7' };
  }
}

/* ---------- Light ---------- */

/** A lamp's color from its color temperature (kelvin), as sRGB hex (Tanner Helland's fit). */
export function kelvinToHex(k: number): string {
  const t = Math.min(40000, Math.max(1000, k)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** How a photograph is lit: daylight through the windows, evening with the room's lights, or golden hour; lamp color temperature. */
export type LightMood = 'day' | 'evening' | 'golden';
export interface LightSetup { mood: LightMood; kelvin: number; cabinetLights: boolean }
export const moodSky: Record<LightMood, { top: string; bottom: string; env: number; background: string }> = {
  day: { top: '#ffffff', bottom: '#d9d2c5', env: 1, background: '#f3f1ec' },
  evening: { top: '#20232b', bottom: '#0d0e10', env: 0.15, background: '#1a1c20' },
  golden: { top: '#ffd7a3', bottom: '#8a5a3a', env: 0.6, background: '#2a2018' },
};

/* ---------- Render presets and memory ---------- */

export type RenderPreset = 'preview' | 'presentation' | 'print';
export const renderPresets: Record<RenderPreset, { label: string; method: 'clean' | 'path'; longEdge: number; samples: number; hint: string }> = {
  preview: { label: 'Quick preview', method: 'clean', longEdge: 1600, samples: 12, hint: 'A few seconds: to check a view or a finish.' },
  presentation: { label: 'Presentation', method: 'path', longEdge: 3000, samples: 400, hint: 'Light bouncing around the room, soft shadows, real reflections. A minute or two.' },
  print: { label: 'Print (large)', method: 'path', longEdge: 5000, samples: 900, hint: 'For a printed board or a big screen. Several minutes; needs a computer with plenty of memory.' },
};
/**
 * The picture's size for a preset at a shape, held to what the device can hold: the path tracer keeps
 * several full-size float buffers (about 64 bytes a pixel in all), so a phone or a small laptop gets a
 * smaller picture rather than running out of memory. deviceMemoryGB from navigator.deviceMemory.
 */
export function renderSize(preset: RenderPreset, aspect: number, deviceMemoryGB = 8): { width: number; height: number; reduced: boolean } {
  const p = renderPresets[preset];
  let long = p.longEdge;
  const bytesPerPixel = p.method === 'path' ? 64 : 24;
  const budget = Math.max(0.25, deviceMemoryGB) * 1024 ** 3 * 0.12;
  const pixels = (l: number) => (aspect >= 1 ? l * (l / aspect) : l * (l * aspect));
  let reduced = false;
  while (pixels(long) * bytesPerPixel > budget && long > 800) { long = Math.round(long * 0.85); reduced = true; }
  const width = Math.round(aspect >= 1 ? long : long * aspect), height = Math.round(aspect >= 1 ? long / aspect : long);
  return { width, height, reduced };
}

/* ---------- Composing a shot ---------- */

export type ShotKind = 'elevation' | 'corner' | 'detail' | 'overview';
export const shotKinds: { v: ShotKind; label: string; hint: string }[] = [
  { v: 'elevation', label: 'Straight on, eye level', hint: 'Square to the wall from the far side of the room, camera level so verticals stay vertical.' },
  { v: 'corner', label: 'Two-point corner', hint: 'From a corner of the room at eye height, the classic kitchen shot.' },
  { v: 'detail', label: 'Detail', hint: 'Close and a little low: hardware, mouldings, the finish.' },
  { v: 'overview', label: 'Overview', hint: 'A little above eye level, wide, to show the whole room.' },
];
/**
 * A camera for a kind of shot of a run of cabinets (its center and width along a wall) in a room.
 * Room coordinates in inches: x along the wall, y up, z out from it. The camera is level (target at
 * eye height) so verticals stay vertical, like an architectural photographer's shift lens.
 */
/**
 * Where a point lands in the picture from a camera at `pos` looking at `target` with a vertical field of view
 * `fov` (degrees) and the picture's `aspect`: -1…1 across and up the frame (outside: cut off), or null when the
 * point is behind the camera. Room coordinates in inches, y up. (6.6a closeout: framing is checked by projecting
 * the subject's corners, so an oblique corner view is held to the same test as a straight one.)
 */
export function projectToFrame(pos: [number, number, number], target: [number, number, number], fov: number, aspect: number, p: [number, number, number]): [number, number] | null {
  const f = [target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]];
  const fl = Math.hypot(f[0], f[1], f[2]); const fw = f.map((v) => v / fl);
  // right = forward × up, up' = right × forward
  let r = [fw[1] * 0 - fw[2] * 1, fw[2] * 0 - fw[0] * 0, fw[0] * 1 - fw[1] * 0]; const rl = Math.hypot(r[0], r[1], r[2]); r = r.map((v) => v / rl);
  const u = [r[1] * fw[2] - r[2] * fw[1], r[2] * fw[0] - r[0] * fw[2], r[0] * fw[1] - r[1] * fw[0]];
  const d = [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]];
  const z = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2];
  if (z <= 0.01) return null;
  const t = Math.tan((fov * Math.PI) / 360);
  return [(d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / (z * t * aspect), (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * t)];
}

export function composeShot(kind: ShotKind, run: { centerX: number; width: number; height: number; /** Height of its lowest part above the floor (0: on the floor). */ bottom?: number; /** How far it stands out from the wall (cabinets about 24"); its front corners are checked too. */ depth?: number; /** It stands in the room (furniture), not against the wall: the camera looks down at its middle from as far back as the room allows. */ free?: boolean }, room: { width: number; depth: number }, aspect = 1.5): { pos: [number, number, number]; target: [number, number, number]; fov: number; /** False: the room is too shallow to fit the whole subject even with the widest lens (it's cropped; said to the owner). */ fits: boolean } {
  const bottom = run.bottom ?? 0, top = bottom + run.height;
  // Straight on, the camera stands level at the middle of what it shows (between 40" and 60"), so the least is cut top or bottom; others at eye height
  const eye = kind === 'overview' ? 72 : kind === 'detail' ? 44 : kind === 'elevation' ? Math.min(60, Math.max(40, (bottom + top) / 2)) : 60;
  let fov = kind === 'detail' ? 30 : kind === 'overview' ? 55 : 45;
  // What has to fit across the picture: the run with a margin (a detail: a door's width or so)
  const half = (kind === 'detail' ? Math.min(run.width, 36) : run.width * 1.12 + 12) / 2;
  // ...and top to bottom (6.6a): from its foot (a little floor) to its top, the camera being level (a detail: not required)
  const halfV = kind === 'detail' ? 0 : Math.max(eye - Math.max(0, bottom - 6), top + 6 - eye);
  // fov is vertical (as three.js has it); across the picture it's wider by the picture's shape
  const need = (f: number) => Math.max(half / (Math.tan((f * Math.PI) / 360) * Math.max(0.3, aspect)), halfV / Math.tan((f * Math.PI) / 360));
  const maxBack = Math.max(24, room.depth - 6);
  // A room too shallow to back up far enough: a wider lens, as a photographer would (up to 70°)
  while (need(fov) > maxBack && fov < 70) fov += 2.5;
  const free = !!run.free && kind !== 'detail';
  // Furniture stands in the room: from as far back as the room allows, above it, looking down at its middle (a level camera
  // at its height can't see the floor at its near edge); the lens then narrows to it below
  const back = free ? maxBack : Math.min(maxBack, Math.max(kind === 'detail' ? 30 : 60, need(fov)));
  const side = run.centerX < room.width / 2 ? Math.min(room.width - 12, run.centerX + run.width * 0.6) : Math.max(12, run.centerX - run.width * 0.6);
  const pos: [number, number, number] = [kind === 'corner' ? side : run.centerX, free ? Math.max(eye, top + 24) : eye, back];
  const target: [number, number, number] = free ? [run.centerX, (bottom + top) / 2, (run.depth ?? 0) / 2] : [run.centerX, kind === 'detail' ? 36 : eye, 0];
  if (free) fov = 30;
  if (kind === 'detail') return { pos, target, fov, fits: true };
  // The subject's eight corners (each end, floor and top, at the wall and at its front), projected from where the
  // camera actually stands: the lens widens until they're all in the picture, or the crop is said (up to 70°)
  const x0 = run.centerX - run.width / 2, x1 = run.centerX + run.width / 2, dz = Math.min(run.depth ?? 24, Math.max(0, back - 12));
  const corners: [number, number, number][] = [];
  for (const x of [x0, x1]) for (const y of [bottom, top]) for (const z of [0, dz]) corners.push([x, y, z]);
  const inFrame = (f: number) => corners.every((c) => { const q = projectToFrame(pos, target, f, Math.max(0.3, aspect), c); return !!q && Math.abs(q[0]) <= 1.0001 && Math.abs(q[1]) <= 1.0001; });
  while (!inFrame(fov) && fov < 70) fov += 2.5;
  return { pos, target, fov, fits: inFrame(fov) };
}

/* ---------- AI-enhanced pictures ---------- */

export const AI_LABEL = 'AI-enhanced visualization';
export const AI_DISCLAIMER = 'AI-enhanced image for illustration: it may differ from the engineered design. The drawings, the model renderings and the written scope are what will be built.';
/** Where a picture came from: the model (authoritative), an AI editor, or a camera. */
export type PictureSource = 'model' | 'ai' | 'photo';
export const sourceOf = (img: { kind: 'photo' | 'rendering'; source?: PictureSource; design?: string; shotId?: string }): PictureSource => img.source ?? (img.kind === 'photo' ? 'photo' : img.design || img.shotId ? 'model' : 'ai');

/**
 * The pictures fit to show a customer: an AI-enhanced picture only goes out with at least one picture
 * rendered from the model (the authoritative one), and is always labelled. Returns the list in order,
 * with labels, and what was held back and why.
 */
export function presentablePictures<T extends { id: string; kind: 'photo' | 'rendering'; source?: PictureSource; design?: string; shotId?: string; name: string }>(list: T[]): { pictures: (T & { label?: string; disclaimer?: string })[]; held: { id: string; why: string }[] } {
  const hasModel = list.some((x) => sourceOf(x) === 'model');
  const held: { id: string; why: string }[] = [];
  const pictures = list.flatMap((x) => {
    const s = sourceOf(x);
    if (s === 'ai' && !hasModel) { held.push({ id: x.id, why: 'An AI-enhanced picture goes out only with a rendering of the model itself.' }); return []; }
    return [s === 'ai' ? { ...x, label: AI_LABEL, disclaimer: AI_DISCLAIMER } : x];
  });
  return { pictures, held };
}

/**
 * An AI-enhanced picture goes out only next to the model rendering it was made from (or, when that isn't
 * known, a model rendering of the same design): that rendering is added just before it if it wasn't
 * chosen, and an AI picture with no model rendering to go with it is left out.
 */
export function withModelCompanions<T extends { id: string; kind: 'photo' | 'rendering'; source?: PictureSource; design?: string; altId?: string; fromId?: string; name: string }>(chosen: T[], all: T[]): T[] {
  const out: T[] = [];
  const has = (x: T) => out.some((y) => y.id === x.id);
  for (const x of chosen) {
    if (sourceOf(x) !== 'ai') { if (!has(x)) out.push(x); continue; }
    const model = (c: T) => sourceOf(c) === 'model' && (x.fromId ? c.id === x.fromId : (c.altId ?? '') === (x.altId ?? ''));
    const mate = chosen.find(model) ?? all.find(model);
    if (!mate) continue;
    if (!has(mate)) out.push(mate);
    out.push(x);
  }
  return out;
}
