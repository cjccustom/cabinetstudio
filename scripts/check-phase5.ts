// Phase 5: rendering looks and presets, AI-picture provenance, presentations, the portal showroom,
// furniture engineering and the sales record. Sample kitchen and fictional customers only.
//   npm run check:phase5
import { designKey } from '../src/model/rendering';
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
import { newTable, tableEstimate, type DiningTable } from '../src/model/furniture';
import { APRON_T, tableParts } from '../src/model/tableParts';
import { componentOutlines, engineer, outlinesDxf, panelGap, roughThickness, tenonThickness } from '../src/model/joinery';
import { engineeringHtml } from '../src/drawings/furnitureEng';
import { tableViews } from '../src/drawings/tableViews';
import { partPresets, type CustomPart } from '../src/model/customParts';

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
  // Each picture carries the design key of the design it shows (as the renderer stamps it): 6.4 holds back pictures of an earlier version
  const kA = designKey(switchAlt(p, A)), kB = designKey(p);
  p = { ...p, render: { ...(p.render ?? {}), images: [img('a-front', { source: 'model', shotId: 's1', altId: A, altName: 'Design A', design: kA }), img('b-front', { source: 'model', shotId: 's1', altId: B, altName: 'Stained walnut', design: kB }), img('day', { source: 'model', shotId: 's2', mood: 'day', design: kB }), img('eve', { source: 'model', shotId: 's2', mood: 'evening', design: kB }), img('gem', { source: 'ai' })], shots: [{ id: 's1', name: 'From the doorway', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 45, aspect: 1.5 }, { id: 's2', name: 'The island', pos: [0, 0, 0], quat: [0, 0, 0, 1], fov: 45, aspect: 1.5 }] } as never };
  const plan = newPlan(p);
  eq('with alternatives, none is shown until the owner clears it for the client', presentationData(p, plan).alternatives.length, 0);
  p = { ...p, clientAlts: [A, B] };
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
  eq('the package: title, both designs and prices, the comparison, elevations, the pictures embedded, the fine print', [html.includes(plan.title), html.includes('Stained walnut'), html.includes(`$${Math.round(d.alternatives[0].price).toLocaleString('en-US')}`), html.includes('Side by side'), html.includes('<svg id="elev">'), html.includes('data:image/jpeg;base64,AAAA'), html.includes('Your proposal and its terms govern'), /30 days|valid for/.test(html)].join(), 'true,true,true,true,true,true,true,false');
  eq('…and no internal words in it', /\b(margin|markup|labor rate|overhead|our cost|hours)\b/i.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), false);
  eq('…a picture not given as embedded data is left out (it would need a connection)', html.includes('https://example.test'), false);
  const internalOnly = presentationData({ ...p, clientAlts: [B] }, { ...plan, altIds: [A, B] });
  eq('a plan naming an internal design still doesn’t show it, or its pictures', `${internalOnly.alternatives.map((a) => a.id).join()}|${internalOnly.alternatives.flatMap((a) => a.pictures).some((x) => x.id === 'a-front')}|${internalOnly.pairs.length}`, `${B}|false|0`);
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

/* ---------- Groups 4–6: furniture design and engineering ---------- */
{
  const base = { ...newTable(), id: 't1', name: 'Fictional dining table', length: 84, width: 40, height: 30, species: 'White oak', legSize: 2.5, apron: 4 } as DiningTable;
  const proj = normalize(sampleProject());
  // Existing designs: prices and parts exactly as before
  const before = tableEstimate(base, proj), std = tableEstimate({ ...base, estimateFrom: 'standards' }, proj);
  eq('a table without the new choices: hours as before (the standards price it)', JSON.stringify(before.hours), JSON.stringify(std.hours));
  eq('…and its legs and aprons are plain boxes as before', tableParts(base).some((p) => p.sideProfile), false);
  // Legs
  const sabre = tableParts({ ...base, leg: 'sabre' }).find((p) => p.role === 'leg')!;
  eq('sabre legs: a profile sweeping out below the apron, the left pair mirrored', `${!!sabre.sideProfile}|${Math.max(...sabre.sideProfile!.map((q) => q[0])) > base.legSize}|${sabre.boxes.filter((b) => b.mirror).length}`, 'true|true|2');
  const t4 = tableParts({ ...base, leg: 'tapered4' }).find((p) => p.role === 'leg')!;
  eq('legs tapered on all four faces', `${t4.taperTo}|${/all four faces/.test(t4.note ?? '')}`, `${base.legSize * 0.6}|true`);
  const part = { ...partPresets[0].make(), id: 'pp1', updatedAt: 1, name: 'Fictional leg profile' } as CustomPart;
  const custom = tableParts({ ...base, leg: 'custom', legPart: part }).find((p) => p.role === 'leg')!;
  const xs = custom.sideProfile!.map((q) => q[0]), ys = custom.sideProfile!.map((q) => q[1]);
  eq('a part builder profile as the leg: scaled to the leg’s size and height', `${Math.round(Math.max(...xs) - Math.min(...xs))}|${Math.round(Math.max(...ys) - Math.min(...ys))}`, `${Math.round(base.legSize)}|${Math.round(base.height - base.top)}`);
  eq('the new legs are priced as shaped work (more than square)', tableEstimate({ ...base, leg: 'sabre' }, proj).hours.reduce((s, h) => s + h.hours, 0) > tableEstimate({ ...base, leg: 'square' }, proj).hours.reduce((s, h) => s + h.hours, 0), true);
  // Arches
  const arched = tableParts({ ...base, apronArch: 1 }).filter((p) => p.role === 'apron');
  eq('arched aprons: a side profile rising 1" at the middle, straight at the tenons', `${arched.every((p) => !!p.sideProfile)}|${Math.max(...arched[0].sideProfile!.map((q) => q[1]).slice(1, -3))}`, 'true|1');
  // Joinery
  const e = engineer(base);
  eq('mortise and tenon: four aprons, eight joints, tenons a third of the apron (5/16")', `${e.joints.filter((j) => /into the legs/.test(j.label)).reduce((s, j) => s + j.count, 0)}|${tenonThickness(APRON_T)}`, '8|0.3125');
  eq(`rough stock: 2-1/2" legs from 12/4, the ${base.top}" top from ${roughThickness(base.top).nominal} (rough 1" longer)`, `${e.components.find((c) => c.role === 'leg')!.rough.nominal}|${e.components.find((c) => c.role === 'top')!.rough.nominal}|${e.components.find((c) => c.role === 'leg')!.rough.l - e.components.find((c) => c.role === 'leg')!.finished.l}`, `12/4|${roughThickness(base.top).nominal}|1`);
  eq('thick legs glued up from 8/4', roughThickness(4.5).nominal, '3 × 8/4 glued up');
  eq('board feet: rough with 15% waste to buy', Math.abs(e.bf.withWaste - e.bf.rough * 1.15) < 0.11, true);
  eq('the top moves across its width with the seasons; each fastener allows half of it', `${e.movement.top > 0.25}|${e.movement.slot >= e.movement.top / 2}`, 'true|true');
  eq('buttons by default, at least two per apron', (e.fasteners.find((f) => /buttons/i.test(f.name))?.qty ?? 0) >= 8, true);
  eq('figure-8s or Z-clips when chosen', `${engineer({ ...base, topAttach: 'figure8' }).fasteners.some((f) => /Figure-8/.test(f.name))}|${engineer({ ...base, topAttach: 'zclips' }).fasteners.some((f) => /Z-clip/.test(f.name))}`, 'true|true');
  const dw = engineer({ ...base, joinery: 'dowel' });
  eq('dowels: counted per end, and on the hardware list', `${dw.joints.every((j) => j.kind !== 'mortise-tenon')}|${dw.fasteners.filter((f) => /dowels/i.test(f.name)).reduce((s, f) => s + f.qty, 0) >= 16}`, 'true|true');
  eq('slender legs: the tenons would meet inside the leg: mitre them, said', engineer({ ...base, legSize: 1.75 }).checks.some((c) => /mitre their ends/.test(c)), true);
  eq('a deep arch is pointed out', engineer({ ...base, apronArch: 2.5 }).checks.some((c) => /arch/.test(c)), true);
  const tr = engineer({ ...base, base: 'trestle' });
  eq('trestle: wedged through tenons, a knock-down stretcher on bed bolts', `${tr.joints.some((j) => j.kind === 'through-tenon')}|${tr.fasteners.some((f) => /Bed bolts/.test(f.name))}`, 'true|true');
  eq('the checks never claim strength', /not an engineering rating/.test(e.note), true);
  eq('a floating panel’s gap from its width and species', panelGap(20, 'White oak').eachSide > 0, true);
  // Estimating from the joinery: only when chosen
  const byJ = tableEstimate({ ...base, estimateFrom: 'joinery' }, proj);
  eq('priced from the joinery when chosen: the base lines become one, from the joints', `${byJ.hours.some((h) => /from the joinery/.test(h.label))}|${byJ.hours.some((h) => /legs$|aprons/.test(h.label))}|${Math.abs((byJ.hours.find((h) => /from the joinery/.test(h.label))?.hours ?? 0) - e.hours) < 0.01}`, 'true|false|true');
  // Drawings and the CNC
  const html = engineeringHtml({ ...base, leg: 'sabre', apronArch: 1, breadboard: true }, { company: ['CJC Custom Carpentry LLC'], job: 'Fictional job' });
  eq('the engineering set: overall views, exploded, components rough and finished, component drawings, joinery details, hardware, movement, assembly, checks, labor', ['Overall', 'Exploded', 'Components: finished and rough', 'Component drawings', 'Joinery details', 'Hardware schedule', 'Wood movement', 'Assembly', 'Checks', 'Labor'].every((h) => html.includes(`<h2>${h}`)), true);
  eq('…with the breadboard detail and the disclaimer', `${html.includes('Breadboard end')}|${html.includes('not an engineering rating')}`, 'true|true');
  const outs = componentOutlines({ ...base, leg: 'sabre', apronArch: 1 });
  const ap = outs.find((o) => /Apron/.test(o.name))!;
  eq('CNC outlines: aprons with their tenons (full length), shaped legs with their mortises, the top', `${Math.round(Math.max(...ap.pts.map((q) => q[0])))}|${outs.some((o) => /Leg/.test(o.name) && (o.holes?.length ?? 0) > 0)}|${outs.some((o) => /Top/.test(o.name))}`, `${Math.round(tableParts(base).find((p) => p.role === 'apron')!.length)}|true|true`);
  const dxf = outlinesDxf(outs);
  eq('…as a DXF in inches, a layer per part, mortises as pockets', `${dxf.includes('$INSUNITS')}|${(dxf.match(/LWPOLYLINE/g) ?? []).length >= outs.length}|${/POCKET/.test(dxf)}|${dxf.trim().endsWith('EOF')}`, 'true|true|true|true');
  const sv = tableViews({ ...base, leg: 'sabre' }, { plan: { x: 0, y: 0, w: 6, h: 3 }, side: { x: 0, y: 3, w: 6, h: 3 }, end: { x: 6, y: 3, w: 3, h: 3 }, section: null }).svg;
  eq('the side elevation draws the sabre profile', (sv.match(/<polygon/g) ?? []).length >= 2, true);
}


/* ---------- Choices in the proposal, and coming back from the client's page ---------- */
later(async () => {
  const { choicesForProposal, newDecision, choose, decisionState } = await import('../src/model/decisions');
  const { withClientChoices, withChoicesDoc } = await import('../src/ui/Portal');
  const hw = { ...newDecision('Hardware', ['Knobs', 'Brass pulls']), id: 'hw' };
  hw.options[1].priceDelta = 450;
  const paint = { ...newDecision('Paint', ['White']), id: 'paint' };
  const made = [choose(hw, hw.options[1].id, 'Ann', 'fp', false).decision, choose(paint, paint.options[0].id, 'Ann', 'fp', false).decision];
  const ch = choicesForProposal(made);
  eq('a proposal includes the choices made: a priced line for each that changes the price, and which option of each', `${ch.total}|${ch.lines.length}|${ch.included.hw === hw.options[1].id}|${ch.included.paint === paint.options[0].id}`, '450|1|true|true');
  const approved = [{ ...made[0], changeOrder: { id: 'c', number: 2, approved: true } }];
  eq('…a choice already approved by a change order isn’t priced again', `${choicesForProposal(approved).total}|${/change order 2/.test(choicesForProposal(approved).rows[0].label)}`, '0|true');
  eq('the agreement lists the choices included in its price', /Your choices included in this price[\s\S]*Brass pulls[\s\S]*\+\$450/.test(withChoicesDoc('<html><body><p>Agreement</p></body></html>', { ...sampleProject(), decisions: made })), true);
  const p: Project = { ...sampleProject(), decisions: [hw, paint] };
  const st = (state: string, extra: object = {}) => ({ job_id: 'j', url: '', version: 1, signed: { name: 'Ann', at: 1, version: 1 }, decisions_made: [{ id: 'hw', optionId: hw.options[1].id, name: 'Ann', at: 5, state, ...extra }], change_orders: [{ id: 'co1', number: 3 }] }) as never;
  const a = withClientChoices(p, st('awaiting-change-order')).decisions![0];
  eq('back from the page: a choice waiting for a change order isn’t made yet', `${a.chosen?.optionId === hw.options[1].id}|${decisionState(a, '2026-01-01')}`, 'true|awaiting change order');
  const b = withClientChoices(p, st('in-change-order', { changeOrder: { id: 'co1', number: 3 } })).decisions![0];
  eq('…once its change order is signed, it is, tied to that change order', `${decisionState(b, '2026-01-01')}|${b.changeOrder?.number}|${b.changeOrder?.approved}`, 'made|3|true');
});


/* ---------- What goes to the customer, read as text ---------- */
later(async () => {
  const { customerFindings, externalRefs } = await import('../src/model/customerSafe');
  const { quoteDoc } = await import('../src/model/client');
  const { jobCustomerSet } = await import('../src/drawings/sheets');
  const { proposalPictures } = await import('../src/ui/Portal');
  const { withModelCompanions } = await import('../src/model/renderLook');
  const { projectPage } = await import('../portal/src/pages');
  const caught = [
    'Our margin on this is 32%', 'markup 1.4', 'Labor rate $85/hr', 'Shop hours: 46', 'CNC nesting on 14 sheets', 'cut list attached', '12 board feet',
    'From Eagle, door order', 'https://cjc-portal.example.workers.dev/0123456789abcdef0123456789abcdef01234567', 'shop_key=abc', 'realm id 9130', 'dropbox.com/home/Apps/x', '<!-- internal only: discount if pushed -->', '<img alt="owner note: slow payer">',
  ].filter((t) => !customerFindings(`<p>${t}</p>`).length);
  eq('the text check catches costs, margins, labor rates and hours, manufacturing, suppliers and admin details, in words, comments and attributes', caught.join(' | '), '');
  eq('…and passes ordinary customer wording (installation, care, a deposit, styles)', customerFindings('<p style="margin:0">Installation included. Wipe with a damp cloth within 24 hours of a spill. Deposit of $15,000 due at signing.</p>').length, 0);
  const p = { ...normalize(sampleProject()), client: { first: 'Fictional', last: 'Customer' } as never };
  eq('the sample proposal’s agreement reads clean', customerFindings(quoteDoc(p, { online: true })).map((f) => f.text).join(' | '), '');
  for (const set of ['customer'] as const) eq(`the ${set} drawing set reads clean (titles, notes and SVG text)`, customerFindings(jobCustomerSet(p).map((s) => `${s.title} ${s.svg}`).join(' ')).map((f) => f.text).join(' | '), '');
  // The client's page as the portal draws it, with everything on it
  const job = { jobId: 'j', token: 't', project: 'Fictional kitchen', stage: 'proposal', client: { first: 'Fictional', last: 'Customer' }, renderings: [{ id: 'r0', name: 'From the model' }], views: [], invoices: [], comments: [],
    proposal: { agreementHtml: quoteDoc(p, { online: true }), total: 40000, deposit: 12000, publishedAt: 1, version: 1, hash: 'h', terms: 'Terms.', sections: [{ label: 'Cabinets', price: 40000 }] },
    selections: [{ id: 's', title: 'Hardware', required: true, rev: 'r', options: [{ id: 'o', label: 'Brass pulls', priceDelta: 450 }] }], info: { milestones: [{ label: 'Installation', date: '2027-03-01' }], alternatives: [{ id: 'a', name: 'Painted', total: 40000, highlights: ['Painted maple'] }, { id: 'b', name: 'Walnut', total: 46000, highlights: ['Walnut'] }] } } as never;
  const page = projectPage(job, { company: ['CJC Custom Carpentry'], about: '', terms: 'Terms.', docs: [] } as never, 't');
  eq('the client’s page reads clean, and needs nothing from elsewhere but its own pictures', `${customerFindings(page).map((f) => f.text).join(' | ')}|${externalRefs(page).filter((u) => !u.startsWith('/p/t')).join(' ')}`, '|');
  // Proposal pictures: only the design priced, and an AI picture only beside its model rendering
  const A = 'alt-1';
  let q = addAlt({ ...p, altId: A }, 'Walnut');
  const W = q.altId!;
  const pic = (id: string, extra: object) => ({ id, kind: 'rendering' as const, name: id, note: id, url: `data:image/png;base64,AA${id}`, at: 1, ...extra });
  q = { ...q, render: { ...(q.render ?? {}), images: [pic('mA', { source: 'model', altId: A }), pic('mW', { source: 'model', altId: W }), pic('aiW', { source: 'ai', altId: W, fromId: 'mW' }), pic('aiX', { source: 'ai', altId: W, fromId: 'missing' })] } } as never;
  eq('the proposal’s pictures: only the design it prices; the AI one beside its model rendering, labelled; one without, left out', proposalPictures(q).map((x) => x.name).join(), 'mW,AI-enhanced visualization: aiW');
  const comp = withModelCompanions([pic('ai', { source: 'ai', fromId: 'm' })], [pic('m', { source: 'model' }), pic('ai', { source: 'ai', fromId: 'm' })]);
  eq('an AI picture picked alone brings its model rendering with it', comp.map((x) => x.id).join(), 'm,ai');
});

(async () => {
  for (const f of extra) await f();
  console.log(failed ? `${failed} of ${failed + passed} phase 5 checks FAILED` : `All ${passed} phase 5 checks passed`);
  if (failed) process.exit(1);
})();
