// Phase 5: rendering looks and presets, AI-picture provenance, presentations, the portal showroom,
// furniture engineering and the sales record. Sample kitchen and fictional customers only.
//   npm run check:phase5
import { AI_LABEL, composeShot, glassLook, grainVariation, kelvinToHex, metalLook, paintLook, presentablePictures, renderSize, sourceOf, stainLook } from '../src/model/renderLook';
import { finishLook } from '../src/model/surfaces';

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

(async () => {
  for (const f of extra) await f();
  console.log(failed ? `${failed} of ${failed + passed} phase 5 checks FAILED` : `All ${passed} phase 5 checks passed`);
  if (failed) process.exit(1);
})();
