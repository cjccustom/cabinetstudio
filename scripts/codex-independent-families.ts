import { sampleProject, presets, cabinetFromPreset } from '../src/model/defaults';
import { cabinetFamilies, familyOf } from '../src/model/families';
import { doorHinges } from '../src/model/mounting';
import { runScheduleHtml } from '../src/drawings/runSchedule';
import { shopGroups } from '../src/drawings/sheets';
import { defaultCutlist, designParts } from '../src/model/cutlist';
import type { Cabinet } from '../src/model/types';

const sample = sampleProject();
const preset = presets.find(p => p.id === 'base-1dr2')!;
function pair(first: Partial<Cabinet> = {}, second: Partial<Cabinet> = {}) {
  const left = { ...cabinetFromPreset(preset, 'back', 42, []), id: 'fixture-1', name: 'T01', width: 30, leftEnd: 'hidden', rightEnd: 'hidden' } as Cabinet;
  const right = { ...structuredClone(left), id: 'fixture-2', name: 'T02', offset: 156 };
  return { ...sample, name: 'Fictional manufacturing families', room: {...sample.room, width:240}, cabinets: [{...left,...first},{...right,...second}], islands: [], openings: [] };
}
let failed = 0;
function check(condition: boolean, label: string) {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${label}`);
  if (!condition) failed++;
}
function classify(p: ReturnType<typeof pair>) {
  const f = cabinetFamilies(p);
  return p.cabinets.map(c=>familyOf(f,c.id)!);
}
const [baselineA, baselineB] = classify(pair());
check(baselineA.variant===baselineB.variant,'exact duplicates share one variant');
for (const [denominator, label] of [[32,'1/32'],[16,'1/16'],[8,'1/8']] as const) {
  const project = pair({}, {width:30+1/denominator});
  const [a,b] = classify(project);
  check(a.family===b.family && a.variant!==b.variant && b.exceptions.some(e=>e.what==='width' && e.delta===1/denominator),'width delta '+label+' remains an explicit variant');
  check(runScheduleHtml(project,'back').includes('30 '+label+'&quot; ◆') || runScheduleHtml(project,'back').includes('30 '+label+'" ◆'),'run schedule visibly preserves '+label);
}
const plain = pair();
const [joinA,joinB] = classify(pair({}, {overrides:{dadoDepth: plain.settings.dadoDepth+1/16}}));
check(joinA.family!==joinB.family,'same profile with different dado depth splits families');
const [endA,endB] = classify(pair({}, {rightEnd:'exposed', rightPanel:'flat'} as Partial<Cabinet>));
check(endA.family!==endB.family,'same face with different finished end splits families');
const rows = plain.cabinets[0].rows.map(r=>r.type==='doors'?{...r,doors:1 as const}:r);
const hands = pair({rows},{rows});
const [handA,handB] = classify(hands);
const edges = hands.cabinets.map(c=>doorHinges(hands,c).map(h=>h.edge).join(','));
check(edges[0]==='left' && edges[1]==='right','authoritative hinge model produces opposite single-door hands');
check(handA.variant!==handB.variant,'opposite boring sides stay separate at exact-variant level');
const duplicate = pair({}, {name:'T01'});
const tags = [...runScheduleHtml(duplicate,'back').matchAll(/class="tag">([^<]+)/g)].map(x=>x[1]);
check(new Set(tags).size===tags.length,'operator-facing cabinet identifiers remain unique with duplicate names');
check(shopGroups(hands).length === 2, 'shop sheets keep opposite hinge handing on separate build references');
const sameNames = designParts(duplicate, defaultCutlist(duplicate));
const byCabinet = duplicate.cabinets.map(c => new Set(sameNames.filter(part => part.id.startsWith(c.id + ':')).map(part => part.pid)));
check([...byCabinet[0]].every(pid => pid === undefined || !byCabinet[1].has(pid)), 'printed part numbers resolve to only one cabinet even with duplicate display names');

const grainProject = pair();
const grainData = defaultCutlist(grainProject);
const grainPart = designParts(grainProject, grainData).find(part => part.id.startsWith('fixture-2:') && part.grain);
check(Boolean(grainPart), 'grain fixture includes a directional part');
if (grainPart) {
  grainData.grain[grainPart.id] = false;
  const updated = designParts(grainProject, grainData);
  check(updated.find(part => part.id === grainPart.id)?.grain === false && updated.some(part => part.id.startsWith('fixture-1:') && part.grain), 'individual grain change reaches only the keyed cutting part');
}
process.exitCode = failed ? 1 : 0;
