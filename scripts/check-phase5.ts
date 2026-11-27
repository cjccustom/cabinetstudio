// Phase 5: rendering looks and presets, AI-picture provenance, presentations, the portal showroom,
// furniture engineering and the sales record. Sample kitchen and fictional customers only.
//   npm run check:phase5
import { AI_LABEL, composeShot, glassLook, grainVariation, kelvinToHex, metalLook, paintLook, presentablePictures, renderSize, sourceOf, stainLook } from '../src/model/renderLook';
import { finishLook } from '../src/model/surfaces';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { addAlt, altTabs, switchAlt } from '../src/model/alternatives';
import { quoteTotals } from '../src/model/client';
import { logPresentation, newPlan, packageHtml, presentationData, presentedSummary, privateFields } from '../src/model/presentation';
import { summarize } from '../src/model/dashboard';
import { presentationEffect, type LeadRow } from '../src/model/pipeline';
import type { Project } from '../src/model/types';

let failed = 0, passed = 0;
export const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const extra: (() => void | Promise<void>)[] = [];
export const later = (f: () => void | Promise<void>) => extra.push(f);

/* ---------- Group 1: how finishes look in a photograph ---------- */
{
  const sheens = ['flat', 'matte', 'eggshell', 'satin', 'semi-gloss', 'gloss'].map((s) => paintLook(s));
  eq('paint: the higher the sheen, the smoother and the stronger its clear layer', sheens.every((l, i) => i === 0 || (l.roughness < sheens[i - 1].roughness && l.clearcoat >= sheens[i - 1].clearcoat)), true);
  eq('paint: flat has no clear layer, gloss a full one', `${sheens[0].clearcoat}|${sheens[5].clearcoat}`, '0|1');
  eq('stain grade: the topcoat sets the clear layer; oil has hardly any', `${stainLook('oil').clearcoat < stainLook('satin').clearcoat}|${stainLook('semi-gloss').clearcoatRoughness < stainLook('matte').clearcoatRoughness}`, 'true|true');
  eq('metals in a photo are fully metallic (black isn’t a bare metal)', ['brass', 'polished-nickel', 'chrome', 'unlacquered-brass', 'copper'].every((f) => metalLook(f, 'photo').metalness === 1) && metalLook('black', 'photo').metalness < 0.5, true);
  eq('polished brass is smoother than unlacquered (living) brass, which dulls', metalLook('polished-brass').roughness < metalLook('unlacquered-brass').roughness, true);
  eq('the live view keeps metals part metallic, so they don’t go dark', metalLook('chrome', 'live').metalness, 0.5);
  eq('the original four finishes look as before in the live view', JSON.stringify(finishLook('brass')), JSON.stringify({ color: '#cfac62', metalness: 0.5, roughness: 0.3 }));
  eq('the new finishes use the photo colors in the live view', finishLook('polished-nickel').color, metalLook('polished-nickel').color);
  eq('glass: clear lets light through, frosted scatters it, a mirror reflects it', `${glassLook('clear').transmission}|${glassLook('frosted').roughness > glassLook('clear').roughness}|${glassLook('mirror').metalness}`, '1|true|1');
  const warm = kelvinToHex(2700), cool = kelvinToHex(6500);
  eq('lamp color: 2700 K is warm (more red than blue), 6500 K near white', `${parseInt(warm.slice(1, 3), 16) > parseInt(warm.slice(5, 7), 16)}|${parseInt(cool.slice(1, 3), 16) > 240 && parseInt(cool.slice(5, 7), 16) > 230}`, 'true|true');
  const g1 = grainVariation('door-1'), g2 = grainVariation('door-2');
  eq('each part’s grain shifts its own way, the same way every time', `${JSON.stringify(g1) === JSON.stringify(grainVariation('door-1'))}|${g1.offsetU !== g2.offsetU}|${Math.abs(g1.rotate) < 0.02}`, 'true|true|true');
  const big = renderSize('print', 1.5, 16), small = renderSize('print', 1.5, 2);
  eq('print size on a big computer: the full size', `${big.width}|${big.reduced}`, '5000|false');
  eq('…on a small device: smaller, and said, rather than running out of memory', `${small.width < 5000}|${small.reduced}|${small.width / small.height === 1.5 || Math.abs(small.width / small.height - 1.5) < 0.01}`, 'true|true|true');
  eq('a tall view keeps its shape', renderSize('preview', 0.75).height, 1600);
  const room = { width: 180, depth: 160 };
  const run = { centerX: 90, width: 120, height: 96 };
  const e = composeShot('elevation', run, room), c = composeShot('corner', run, room), d = composeShot('detail', run, room);
  eq('straight on: level (no keystoning), centered, inside the room', `${e.pos[1] === e.target[1]}|${e.pos[0]}|${e.pos[2] < room.depth}`, 'true|90|true');
  eq('corner: from a corner at eye height, level', `${c.pos[0] !== run.centerX}|${c.pos[1]}|${c.pos[1] === c.target[1]}`, 'true|60|true');
  eq('detail: closer, narrower lens', `${d.pos[2] < e.pos[2]}|${d.fov < e.fov}`, 'true|true');
}

/* ---------- Group 1: AI pictures never stand in for the model ---------- */
{
  type Img = { id: string; kind: 'photo' | 'rendering'; name: string; source?: 'model' | 'ai' | 'photo'; design?: string; shotId?: string };
  const model: Img = { id: 'm', kind: 'rendering', name: 'Photo render', design: 'k1', shotId: 's1' };
  const ai: Img = { id: 'a', kind: 'rendering', name: 'Gemini rendering', source: 'ai' };
  const legacyAi: Img = { id: 'g', kind: 'rendering', name: 'Gemini rendering' };
  eq('where a picture came from: told, or worked out for older pictures', [sourceOf(model), sourceOf(ai), sourceOf(legacyAi), sourceOf({ id: 'p', kind: 'photo', name: 'room' })].join(), 'model,ai,ai,photo');
  const alone = presentablePictures([ai]);
  eq('an AI picture alone is held back, saying why', `${alone.pictures.length}|${alone.held.length}|${/model/.test(alone.held[0]?.why ?? '')}`, '0|1|true');
  const both = presentablePictures([ai, model]);
  eq('with a model rendering: both go, the AI one labelled with its disclaimer', `${both.pictures.length}|${both.pictures.find((x) => x.id === 'a')?.label}|${/may differ from the engineered design/.test(both.pictures.find((x) => x.id === 'a')?.disclaimer ?? '')}|${both.pictures.find((x) => x.id === 'm')?.label}`, `2|${AI_LABEL}|true|undefined`);
}

/* ---------- Group 2: presenting to the customer ---------- */
{
  let p: Project = normalize(sampleProject());
  p = { ...p, client: { ...(p.client ?? {}), first: 'Fictional', last: 'Customer' } as never };
  p = addAlt(p, 'Stained walnut');
  const B = p.altId!;
  p = { ...p, settings: { ...p.settings, finish: 'stain', woodSpecies: 'Walnut', pullFinish: 'unlacquered-brass' } };
  const A = altTabs(p).find((t) => t.id !== B)!.id;
  const img = (id: string, extra: Record<string, unknown>) => ({ id, kind: 'rendering' as const, name: id, note: id, url: `https://example.test/${id}.jpg`, at: 1, ...extra });
  p = { ...p, render: { ...(p.render ?? {}), images: [img('a-front', { source: 'model', shotId: 's1', altId: A, altName: 'Design A', design: 'x' }), img('b-front', { source: 'model', shotId: 's1', altId: B, altName: 'Stained walnut', design: 'y' }), img('day', { source: 'model', shotId: 's2', mood: 'day', design: 'z' }), img('eve', { source: 'model', shotId: 's2', mood: 'evening', design: 'z' }), img('gem', { source: 'ai' })], shots: [{ id: 's1', name: 'From the doorway', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 45, aspect: 1.5 }, { id: 's2', name: 'The island', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 45, aspect: 1.5 }] } as never };
  const plan = newPlan(p);
  const d = presentationData(p, plan);
  eq('two design alternatives, each priced as its own proposal would be', `${d.alternatives.length}|${d.alternatives.find((a) => a.id === B)!.price === quoteTotals(p).total}|${d.alternatives.find((a) => a.id === A)!.price === quoteTotals(switchAlt(p, A)).total}`, '2|true|true');
  eq('…compared side by side: finish and hardware differ', `${d.alternatives[0].compare.Finish !== d.alternatives[1].compare.Finish}|${d.alternatives.find((a) => a.id === B)!.compare.Hardware.startsWith('Unlacquered')}`, 'true|true');
  eq('the same view in each design, paired; the same view by day and evening', `${d.pairs.length}|${d.pairs[0]?.shot}|${d.pairs[0]?.byAlt.length}|${d.lighting.length}|${d.lighting[0]?.byMood.map((x) => x.mood).join()}`, '1|From the doorway|2|1|day,evening');
  eq('nothing private in what the customer sees (no costs, margins, hours, rates, cut lists)', privateFields(d).join(), '');
  eq('…and the check catches it when something is', privateFields({ alternatives: [{ price: 1, cost: 2, nested: { laborHours: 3 } }] }).join(), '.alternatives[0].cost,.alternatives[0].nested.laborHours');
  eq('an AI picture shown with model renderings is labelled, and the disclaimer goes in the fine print', `${d.alternatives.flatMap((a) => a.pictures).some((x) => x.label === AI_LABEL)}|${d.disclaimers.some((x) => /may differ/.test(x))}`, 'true|true');
  const onlyB = presentationData(p, { ...plan, altIds: [B], pictureIds: ['b-front'], optionNames: [] });
  eq('the owner picks what’s shown: one design, one picture, no upgrades', `${onlyB.alternatives.length}|${onlyB.alternatives[0].pictures.map((x) => x.id).join()}|${onlyB.options.length}`, '1|b-front|0');
  const html = packageHtml(d, { images: { 'a-front': 'data:image/jpeg;base64,AAAA' }, elevations: [{ name: 'Back wall', svg: '<svg id="elev"></svg>' }], show: plan.show, shop: ['CJC Custom Carpentry LLC'] });
  eq('the package: title, both designs and prices, the comparison, elevations, the pictures embedded, the fine print', [html.includes(plan.title), html.includes('Stained walnut'), html.includes(`$${Math.round(d.alternatives[0].price).toLocaleString('en-US')}`), html.includes('Side by side'), html.includes('<svg id="elev">'), html.includes('data:image/jpeg;base64,AAAA'), html.includes('good for 30 days')].join(), 'true,true,true,true,true,true,true');
  eq('…and no internal words in it', /\b(margin|markup|labor rate|overhead|our cost|hours)\b/i.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), false);
  const noPrices = packageHtml(d, { images: {}, show: { ...plan.show, pricing: false }, shop: [] });
  eq('prices left out when the owner says so', noPrices.includes(`$${Math.round(d.alternatives[0].price).toLocaleString('en-US')}`), false);

  /* Group 7: the sales record */
  let q = logPresentation(p, { how: 'in person', altIds: [A, B], optionNames: ['Island lighting'], pictures: 4, ai: 1, threeD: true }, Date.parse('2026-11-01T12:00:00Z'));
  q = logPresentation(q, { how: 'package', altIds: [A, B], optionNames: [], pictures: 4, ai: 1, threeD: false }, Date.parse('2026-11-02T12:00:00Z'));
  const ps = presentedSummary(q);
  eq('presentations logged: how many, first, alternatives, upgrades, 3D', `${ps.presented}|${ps.firstOn}|${ps.alternatives}|${ps.options}|${ps.threeD}`, '2|2026-11-01|2|1|true');
  const lead = summarize(q, 'quote', 1).lead!;
  eq('the job’s summary carries it for the pipeline', `${lead.presented}|${lead.alternativesShown}|${lead.optionsOffered}|${lead.threeD}`, '2|2|1|true');
  const L = (k: string, o: Partial<LeadRow>): LeadRow => ({ key: k, name: k, source: 'Web', outcome: 'sold', quoteOn: '2026-06-01', quoteValue: 40000, revenue: 40000, ...o });
  const eff = presentationEffect([L('a', { presented: 1, alternativesShown: 2, revenue: 60000 }), L('b', { presented: 1, alternativesShown: 2 }), L('c', { presented: 1, outcome: 'lost' }), L('d', {}), L('e', { outcome: 'lost' }), L('f', { outcome: 'lost' }), L('g', { outcome: 'open' })]);
  eq('presented against not: close rate and average contract (open quotes left out)', `${eff.rows[0].quoted}|${eff.rows[0].sold}|${eff.rows[0].avgValue}|${eff.rows[1].quoted}|${eff.rows[1].sold}`, '3|2|50000|3|1');
  eq('several designs against one', `${eff.rows[2].closeRate}|${eff.rows[3].closeRate}`, `1|${1 / 4}`);
  eq('too few quotes: said so', /too few/.test(eff.note), true);
}

(async () => {
  for (const f of extra) await f();
  console.log(failed ? `${failed} of ${failed + passed} phase 5 checks FAILED` : `All ${passed} phase 5 checks passed`);
  if (failed) process.exit(1);
})();
