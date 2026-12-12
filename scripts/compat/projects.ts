// RC2 compatibility: the same script is bundled against this build and against an older build (production main,
// the rc1 baseline), so projects saved by each can be opened by the other and compared.
//   emit <dir>         write the sample projects as this build saves them (fictional)
//   open <dir> <out>   open every project in <dir> with this build; write what it makes of each (out.json)
//   roundtrip <dir> <outDir>  open and save each again (what a rolled-back app writes back)
// What is compared: the estimate (selling price and its parts), every part's size and material, hardware,
// design checks and release status. Nothing here touches storage or the network.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sampleProject } from '../../src/model/defaults';
import { normalize } from '../../src/store';
import { priceQuote } from '../../src/model/quote';
import { buildParts } from '../../src/model/parts';
import { resolveEnds } from '../../src/model/layout';
import { roomProjects } from '../../src/model/rooms';
import { hardwareOrder } from '../../src/model/hardware';
import { designChecks } from '../../src/model/validate';
import { releaseStatus } from '../../src/model/release';
import type { Project } from '../../src/model/types';

const [mode, a, b] = process.argv.slice(2);

function variants(): Record<string, unknown> {
  const p = normalize(sampleProject());
  const plain = JSON.parse(JSON.stringify(p));
  const v1 = { ...plain }; delete v1.version; // before versions were written: placeholder standards
  const v2 = { ...plain, version: 2 };
  const v3 = { ...plain, version: 3 };
  // The fields this release adds (all optional): a room bound to an exchange location, an opening made from a scan
  // with its provenance. Plain data, so older builds can write and read it too; fictional IDs.
  const pid = plain.projectId ?? 'proj-fictional';
  const door = { id: 'op-scan-1', name: 'Door 1', kind: 'door', wall: 'left', offset: 10, width: 32, height: 80, sill: 0, trim: { flat: 3.5 },
    door: { hinge: 'left', leaves: 1, prehung: true },
    provenance: { source: 'scan', application: 'app-fictional', featureID: 'feat-1', fields: { offset: 'estimated', width: 'estimated', height: 'estimated', kind: 'captured', wall: 'captured', trim: 'assumed', door: 'assumed' } } };
  const openings = [...(plain.openings ?? []), door];
  const rc2 = { ...plain, openings, exchange: { authority: 'fictional.example', projectID: pid, rooms: { 'room-1': { propertyID: 'p1', floorID: 'f1', roomID: 'r1', propertyName: 'Fictional house', floorName: 'Main', roomName: 'Kitchen', boundAt: '2026-12-01T12:00:00Z' } }, applied: [] } };
  return { 'sample-current': plain, 'sample-v1': v1, 'sample-v2': v2, 'sample-v3': v3, 'sample-rc2-fields': rc2 };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
function describe(raw: unknown) {
  const p = normalize(JSON.parse(JSON.stringify(raw)) as Project);
  const q = priceQuote(p);
  const parts = roomProjects(p).flatMap((r) => r.cabinets.flatMap((c) => buildParts(c, r.settings, resolveEnds(r.room, r.cabinets, c))
    .map((x) => `${c.name}|${x.name}|${x.material}|${r2(x.length)}x${r2(x.width)}x${r2(x.thickness)}`))).sort();
  const hw = (() => { try { return JSON.stringify(hardwareOrder(p)).length; } catch (e) { return `error: ${(e as Error).message}`; } })();
  const rel = releaseStatus(p);
  return {
    version: (p as { version?: number }).version ?? null,
    total: r2(q.total), calculated: r2(q.calculated), tax: r2(q.tax),
    parts: parts.length, partsSig: parts.join('\n').length + ':' + parts.slice(0, 3).join(';'),
    partsAll: parts,
    hardware: hw,
    checks: designChecks(p).length,
    release: { ok: (rel as { ok?: boolean }).ok ?? null, open: rel.checks.filter((c) => c.status === 'open').length, off: rel.checks.filter((c) => c.status === 'off').length },
    keys: Object.keys(p).sort(),
    newFields: JSON.stringify({ exchange: (p as { exchange?: unknown }).exchange ?? null, provenance: ((p as { openings?: { provenance?: unknown }[] }).openings ?? []).map((o) => o.provenance ?? null) }),
  };
}

if (mode === 'emit') {
  mkdirSync(a, { recursive: true });
  for (const [k, v] of Object.entries(variants())) writeFileSync(join(a, `${k}.json`), JSON.stringify(v));
} else if (mode === 'open') {
  const out: Record<string, unknown> = {};
  for (const f of readdirSync(a).filter((x) => x.endsWith('.json')).sort()) {
    try { out[f] = describe(JSON.parse(readFileSync(join(a, f), 'utf8'))); } catch (e) { out[f] = { error: (e as Error).message }; }
  }
  writeFileSync(b, JSON.stringify(out, null, 1));
} else if (mode === 'roundtrip') {
  mkdirSync(b, { recursive: true });
  for (const f of readdirSync(a).filter((x) => x.endsWith('.json'))) writeFileSync(join(b, f), JSON.stringify(normalize(JSON.parse(readFileSync(join(a, f), 'utf8')) as Project)));
} else { console.log('usage: emit <dir> | open <dir> <out.json> | roundtrip <dir> <outDir>'); process.exit(2); }
