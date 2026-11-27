// A small G-code reader: enough of the language the router programs use (G0/G1 moves, modal X/Y/Z/F,
// absolute and incremental positions, inch and millimetre units, tool numbers, spindle on and off) to
// draw a program and check it before it goes to the machine. Anything else (arcs, other planes, cutter
// compensation, other work offsets, machine coordinates, canned cycles, unknown codes) is named in a
// warning rather than passed over, so a check never quietly skips part of a program. Reads Cabinet
// Studio's programs and the manufacturers' samples alike. It checks the program against the sheet; it
// doesn't stand in for proving a post on the machine itself.

export interface GSeg { rapid: boolean; tool: number; a: [number, number, number]; b: [number, number, number]; f?: number; line: number }
export interface GRead { segs: GSeg[]; tools: number[]; units: 'mm' | 'in'; bounds: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }; warnings: string[] }

export function readGcode(text: string, units: 'mm' | 'in' = 'mm'): GRead {
  let x = 0, y = 0, z = 0, f: number | undefined, mode = 0, tool = 0, spindle = false;
  // The program's units are the first G20/G21 before any move (else what the caller says); a later
  // change is converted back to them so every coordinate reads in one unit
  let u = units, cur = units, moved0 = false;
  let incremental = false;
  const segs: GSeg[] = [];
  const tools: number[] = [];
  const warnings: string[] = [];
  const scale = () => (cur === u ? 1 : cur === 'in' ? 25.4 : 1 / 25.4);
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/\(.*?\)|;.*$/g, '').toUpperCase().replace(/\s+/g, '');
    if (!line || line === '%' ) return;
    const words = [...line.matchAll(/([A-Z])([-+]?\d*\.?\d+)/g)].map((m) => [m[1], parseFloat(m[2])] as const);
    const at = `Line ${i + 1}`;
    let nx = x, ny = y, nz = z, moved = false, unsupportedMove = '';
    for (const [w, v] of words) {
      if (w === 'G') {
        const g = Math.round(v * 10) / 10;
        if (g === 0 || g === 1) mode = g;
        else if (g === 2 || g === 3) { mode = g; }
        else if (g === 20 || g === 21) {
          const next = g === 20 ? 'in' : 'mm';
          if (!moved0) { u = next; cur = next; }
          else if (next !== cur) { warnings.push(`${at}: units change to ${next === 'in' ? 'inches' : 'millimetres'} partway through the program.`); cur = next; }
        }
        else if (g === 90) incremental = false;
        else if (g === 91) incremental = true;
        // Understood and harmless here: plane XY, comp off, tool length offset on/off, work offset 1, canned cycle off, dwell, exact stop
        else if ([17, 40, 43, 49, 54, 80, 4, 61, 64, 94].includes(g)) { /* fine */ }
        else if (g === 18 || g === 19) warnings.push(`${at}: G${g} works in another plane; only the XY plane (G17) is read.`);
        else if (g === 41 || g === 42) warnings.push(`${at}: cutter compensation (G${g}) isn't read; the checks assume the tool centre follows the coordinates.`);
        else if (g >= 55 && g <= 59.3) warnings.push(`${at}: work offset G${g}; only G54 is read, so positions may be somewhere else on the table.`);
        else if (g === 53) unsupportedMove = 'machine coordinates (G53)';
        else if (g === 28 || g === 30) unsupportedMove = `return to reference (G${g})`;
        else if (g === 92) warnings.push(`${at}: G92 shifts the coordinates; positions after it aren't checked correctly.`);
        else if (g >= 81 && g <= 89) warnings.push(`${at}: canned cycle G${g} isn't read: its holes aren't drawn or checked.`);
        else warnings.push(`${at}: G${g} isn't one this reader knows; check that line by hand.`);
      }
      else if (w === 'X') { nx = incremental ? x + v * scale() : v * scale(); moved = true; }
      else if (w === 'Y') { ny = incremental ? y + v * scale() : v * scale(); moved = true; }
      else if (w === 'Z') { nz = incremental ? z + v * scale() : v * scale(); moved = true; }
      else if (w === 'F') f = v * scale();
      else if (w === 'T') { tool = v; if (!tools.includes(v)) tools.push(v); }
      else if (w === 'M') { if (v === 3 || v === 4) spindle = true; else if (v === 5 || v === 30 || v === 2) spindle = false; }
    }
    if (!moved) return;
    moved0 = true;
    if (unsupportedMove) { warnings.push(`${at}: ${unsupportedMove} isn't read; the move isn't drawn or checked.`); return; }
    if (mode === 2 || mode === 3) warnings.push(`${at}: arc (G${mode}) read as a straight line to its end; the curve itself isn't checked.`);
    const cutting = mode !== 0;
    if (cutting && !spindle) warnings.push(`${at}: cutting move with the spindle off.`);
    if (cutting && f == null) warnings.push(`${at}: cutting move with no feed rate set.`);
    segs.push({ rapid: !cutting, tool, a: [x, y, z], b: [nx, ny, nz], f, line: i + 1 });
    [x, y, z] = [nx, ny, nz];
  });
  if (incremental) warnings.push('The program ends in incremental mode (G91).');
  const all = segs.flatMap((s) => [s.a, s.b]);
  const pick = (k: 0 | 1 | 2, fn: (...v: number[]) => number) => (all.length ? fn(...all.map((p) => p[k])) : 0);
  return { segs, tools, units: u, warnings, bounds: { x0: pick(0, Math.min), x1: pick(0, Math.max), y0: pick(1, Math.min), y1: pick(1, Math.max), z0: pick(2, Math.min), z1: pick(2, Math.max) } };
}

/**
 * What would hurt the machine, the part or the spoilboard: moves sideways through the material at
 * rapid, cuts deeper than the limit, or anything off the sheet. Units as the program's.
 */
export function checkGcode(g: GRead, limits: { length: number; width: number; deepest: number; margin: number }): string[] {
  const out = [...g.warnings];
  for (const s of g.segs) {
    const sideways = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-6;
    if (s.rapid && sideways && Math.min(s.a[2], s.b[2]) < 0) out.push(`Line ${s.line}: rapid move sideways below the top of the sheet.`);
    if (s.b[2] < -limits.deepest - 0.002) out.push(`Line ${s.line}: cuts ${(-s.b[2]).toFixed(3)} deep, past the ${limits.deepest.toFixed(3)} limit.`);
    for (const p of [s.a, s.b]) if (p[2] < 0 && (p[0] < -limits.margin || p[1] < -limits.margin || p[0] > limits.length + limits.margin || p[1] > limits.width + limits.margin)) { out.push(`Line ${s.line}: cutting off the sheet.`); break; }
  }
  return [...new Set(out)].slice(0, 50);
}
