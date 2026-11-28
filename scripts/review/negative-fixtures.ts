// Negative fixtures for the production-release sprint (CS-606, CS-608): the designs as first published,
// kept so a reviewer can see them held. Each folder holds the design file, what's expected (stated
// independently) and the app's design checks.   npm run review:negative   (writes review-build/benchmarks/negative)
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cabinetFromPreset, presets, sampleProject } from '../../src/model/defaults';
import { normalize } from '../../src/store';
import { blocking, designChecks } from '../../src/model/validate';
import { mudroom102Overlapping, multiRoom } from './samples';
import type { Project } from '../../src/model/types';

const OUT = resolve('review-build/benchmarks/negative');
const job = (name: string, id: string, room: Project['room'], cabinets: Project['cabinets'], settings: Partial<Project['settings']> = {}): Project => { const p = normalize(sampleProject()); return { ...p, name, projectId: id, room, cabinets, settings: { ...p.settings, ...settings }, client: { first: 'Benchmark', last: id } as never }; };

const fixtures: { id: string; expected: string; p: Project }[] = [
  { id: '01-frameless-compact', expected: 'Held: Blum Compact hinges are face frame hinges and can\'t hang a frameless door. One hardware block; the hardware order and the release are disabled. The fix is Clip Top (benchmark 01).', p: job('Negative 01: frameless with Compact hinges', 'neg-01', { width: 60, depth: 60, height: 96 }, [cabinetFromPreset(presets.find((x) => x.id === 'base-1dr2')!, 'back', 0, [])], { construction: 'frameless' } as never) },
  { id: '04-mudroom-overlapping', expected: 'Held: 48" benches at 18" and 54" and 48" cubbies at 18" and 54" on a 102" wall. Four collisions block: B1/B2, B2/T2, W1/W2, T2/W2. The fix is 18 + 33 + 33 + 18 (benchmark 04).', p: job('Negative 04: mudroom as first published', 'neg-04', { width: 102, depth: 72, height: 96 }, mudroom102Overlapping()) },
  { id: '10-multi-room-overlapping-mudroom', expected: 'Held: the Ellery mudroom as first published on its 96" wall. Four collisions in the Mudroom block. The fix is 18 + 30 + 30 + 18 (benchmark 10).', p: multiRoom(true) },
];

for (const f of fixtures) {
  const dir = resolve(OUT, f.id);
  mkdirSync(dir, { recursive: true });
  const checks = designChecks(f.p);
  writeFileSync(resolve(dir, 'project.json'), JSON.stringify(f.p, null, 1));
  writeFileSync(resolve(dir, 'expected.md'), `# ${f.p.name}\n\n${f.expected}\n`);
  writeFileSync(resolve(dir, 'validation.json'), JSON.stringify({ blocks: blocking(checks, 'orders').map((c) => ({ area: c.area, room: c.room, message: c.message })), designChecks: checks.map((c) => ({ level: c.level, area: c.area, room: c.room, message: c.message })) }, null, 1));
  console.log(`${f.id}: ${blocking(checks, 'orders').length} blocking`);
}
