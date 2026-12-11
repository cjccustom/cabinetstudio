// Work package 6.6a: stopping a photo render, and composed camera views that don't crop what they show.
//   Framing (no browser): a composed view fits its subject across and top to bottom: base and wall
//     cabinets, a tall pantry run, wall cabinets alone, furniture, in a deep room and a shallow one (where
//     the lens widens, and where even the widest can't fit it, says so).
//   In the built app (software WebGL, Quick): "Cancel now" during a batch keeps nothing and leaves the
//     earlier picture of that view as it was; a restart renders and replaces it with a picture stamped with
//     the design; a design changed while rendering (undo) isn't kept; a single picture can be cancelled or
//     stopped and kept; composing views moves only the live camera (kept views untouched); composed
//     views of a kitchen, a pantry in another room and furniture, as screenshots (SHOTS=dir).
// While software WebGL renders, the page is busy between passes, so buttons are pressed from the page (as a
// click arriving between passes is), not through the test browser's pointer.
// Fictional samples.   npm run build:preview && npm run check:render
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { composeShot, type ShotKind } from '../src/model/renderLook';
import { keepRendered } from '../src/model/renderKeep';
import * as THREE from 'three';
import { designKeyFor } from '../src/model/rendering';
import { normalize } from '../src/store';
import { sampleProject } from '../src/model/defaults';
import { furnitureJob, multiRoom } from './review/samples';
import type { Project } from '../src/model/types';
import { capture } from './nav';
import { committed, serveBuild } from './persist';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else { passed++; console.log(`ok   ${what}`); } };

/* ---------- Framing: what a composed view shows ---------- */
// Independently of how composeShot picks the lens (6.6a closeout: by projection, not distance to the center): a
// three.js camera where it puts it, looking where it looks; the subject's eight corners (each end, floor and top,
// at the wall and at its 24" front) projected; inside the picture when within -1…1 both ways
function shows(kind: ShotKind, run: { centerX: number; width: number; height: number; bottom?: number; depth?: number; free?: boolean }, room: { width: number; depth: number }, aspect: number) {
  const s = composeShot(kind, run, room, aspect);
  const cam = new THREE.PerspectiveCamera(s.fov, aspect, 1, 10000);
  cam.position.set(...s.pos); cam.up.set(0, 1, 0); cam.lookAt(new THREE.Vector3(...s.target)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const bottom = run.bottom ?? 0, top = bottom + run.height, dz = Math.min(run.depth ?? 24, Math.max(0, s.pos[2] - 12));
  const pts: THREE.Vector3[] = [];
  for (const x of [run.centerX - run.width / 2, run.centerX + run.width / 2]) for (const y of [bottom, top]) for (const z of [0, dz]) pts.push(new THREE.Vector3(x, y, z).project(cam));
  const ok = (v: THREE.Vector3) => v.z < 1 && v.z > -1;
  const vert = pts.every((v) => ok(v) && Math.abs(v.y) <= 1.001), across = pts.every((v) => ok(v) && Math.abs(v.x) <= 1.001);
  return { ...s, vert, across };
}
{
  const kitchen = { centerX: 90, width: 144, height: 96 }, room = { width: 180, depth: 160 };
  for (const k of ['elevation', 'corner', 'overview'] as const) {
    const r = shows(k, kitchen, room, 1.6);
    eq(`framing, base and wall cabinets to 96" in a 160"-deep room, ${k}: whole run top to bottom and across, said to fit`, `${r.vert}|${r.across}|${r.fits}`, 'true|true|true');
  }
  // The case that cropped the base cabinets: a straight-on view of a full-height run from a modest distance
  const ellery = shows('elevation', { centerX: 70, width: 140, height: 96 }, { width: 160, depth: 132 }, 1.6);
  eq('framing, the Ellery kitchen straight on (96" run, 132"-deep room): floor to top in the picture', `${ellery.vert}|${ellery.across}|${ellery.fits}`, 'true|true|true');
  eq('…the camera stands at the run’s middle height (48"), not at eye height (60")', ellery.pos[1], 48);
  // (Projected to the cabinets' 24" front, not just the wall: in a 96"-deep room the front top edge of 96" tall cabinets is 66" away and falls just outside even 70°; at 110" it fits)
  const pantry = shows('elevation', { centerX: 40, width: 72, height: 96 }, { width: 84, depth: 110 }, 1.6);
  eq('framing, a tall pantry run in a 110"-deep room: the lens widens to fit it, front edges included, top to bottom', `${pantry.vert}|${pantry.fov > 45}|${pantry.fits}`, 'true|true|true');
  eq('…in a 96"-deep room its front top edge can’t fit even at 70°, and that’s said', composeShot('elevation', { centerX: 40, width: 72, height: 96 }, { width: 84, depth: 96 }, 1.6).fits, false);
  const closet = composeShot('elevation', { centerX: 40, width: 72, height: 96 }, { width: 84, depth: 66 }, 1.6);
  eq('framing, the same run in a 66"-deep room: too shallow even at the widest lens, and says so', `${closet.fits}|${closet.fov}`, 'false|70');
  const wallOnly = shows('elevation', { centerX: 60, width: 96, height: 42, bottom: 54 }, { width: 120, depth: 140 }, 1.6);
  eq('framing, wall cabinets alone (54" to 96"): all of them, camera level at 60"', `${wallOnly.vert}|${wallOnly.pos[1]}`, 'true|60');
  const table = shows('elevation', { centerX: 90, width: 90, height: 30 }, { width: 180, depth: 160 }, 1.6);
  eq('framing, a dining table (90" × 30" high): all of it, camera at 40" looking level', `${table.vert}|${table.across}|${table.pos[1]}`, 'true|true|40');
  const cramped = composeShot('elevation', { centerX: 60, width: 200, height: 96 }, { width: 220, depth: 40 }, 1.6);
  eq('framing, a 200" run in a 40"-deep room: can’t fit even at the widest lens, and says so', `${cramped.fits}|${cramped.fov}`, 'false|70');
  // An oblique view standing well off to one side of a long run: projected, not assumed (it used to be passed without a check)
  const longCorner = shows('corner', { centerX: 100, width: 192, height: 96 }, { width: 220, depth: 150 }, 1.6);
  eq('framing, a 16-foot run from the corner (oblique): every corner of it, near and far end, in the picture, or the crop said', `${longCorner.fits ? `${longCorner.vert}|${longCorner.across}` : 'said'}`, 'true|true');
  const tightCorner = shows('corner', { centerX: 70, width: 140, height: 96 }, { width: 150, depth: 70 }, 1.2);
  eq('framing, a corner view in a 70"-deep room on a squarer screen: either all of it is in, or fits is false (never a silent crop)', tightCorner.fits ? tightCorner.vert && tightCorner.across : true, true);
  eq('…and here it can’t be done, so it says so', tightCorner.fits, false);
  // Furniture stands in the room: from as far back as the room allows, above it, looking down at its middle (the near floor corners in the picture)
  const tableCorner = shows('corner', { centerX: 90, width: 90, height: 30, depth: 40, free: true }, { width: 180, depth: 100 }, 1.5);
  eq('framing, a free-standing table from the corner: every corner of it, near floor included, in the picture', `${tableCorner.fits}|${tableCorner.vert}|${tableCorner.across}|${tableCorner.pos[1] > tableCorner.target[1]}`, 'true|true|true|true');
  const detail = composeShot('detail', kitchen, room, 1.6);
  eq('framing, a detail stays a close-up (not pulled back to fit the whole run)', `${detail.fov}|${detail.fits}`, '30|true');
}

/* ---------- Keeping a finished picture (6.6a closeout): stored, checked again, then committed ---------- */
async function keepTests() {
  const log: string[] = [];
  const fake = (o: { check?: () => string | null; failStore?: boolean; failCommit?: boolean; asset?: string }) => keepRendered({
    store: async () => { log.push('store'); if (o.failStore) throw new Error('upload failed'); return { id: 'new', assetId: o.asset ?? 'asset-new' }; },
    check: () => { log.push('check'); return o.check ? o.check() : null; },
    commit: () => { log.push('commit'); if (o.failCommit) throw new Error('quota'); },
    removeAsset: async (id) => { log.push(`remove ${id}`); },
    old: { assetId: 'asset-old' },
  });
  log.length = 0; let r = await fake({});
  eq('kept: stored, checked, committed, and only then the old picture’s file removed', `${'kept' in r}|${log.join(',')}`, 'true|store,check,commit,remove asset-old');
  log.length = 0; r = await fake({ check: () => 'cancelled' });
  eq('cancelled (or closed, or another job) while it was stored: not committed, the new file removed, the old one kept', `${'discarded' in r && r.discarded}|${log.join(',')}`, 'cancelled|store,check,remove asset-new');
  log.length = 0; r = await fake({ check: () => 'the design changed while it was saved' });
  eq('the design changed while it was stored: not committed, the old picture and its file untouched', `${'discarded' in r}|${log.includes('commit')}|${log.includes('remove asset-old')}`, 'true|false|false');
  log.length = 0; r = await fake({ failCommit: true });
  eq('the commit fails: the new file removed, the old one kept', `${'discarded' in r}|${log.join(',')}`, 'true|store,check,commit,remove asset-new');
  log.length = 0; r = await fake({ failStore: true });
  eq('storing fails: nothing committed or removed', `${'discarded' in r}|${log.join(',')}`, 'true|store');
  log.length = 0; r = await fake({ asset: 'asset-old' });
  eq('a store that hands back the same file: it isn’t removed as if it were the old one', log.includes('remove asset-old'), false);
}

/* ---------- In the built app ---------- */
function png(rgb: [number, number, number]) {
  const w = 16, h = 10;
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return `data:image/png;base64,${Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
type Img = { id: string; url: string; design?: string; shotId?: string };

(async () => {
  await keepTests();
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const open = async (p: Project, mode = 'design', viewport = { width: 1500, height: 950 }) => {
    // W8 (CS-658): served over http, and reloads wait until a write is committed (scripts/persist.ts)
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
    const appUrl = await serveBuild(ctx);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Seed once per page: window.name survives a reload
    await page.addInitScript(([proj, m]) => { if (window.name !== 'seeded') { localStorage.clear(); localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(proj)); localStorage.setItem('cabinet-studio.mode', m as string); window.name = 'seeded'; } }, [p, mode] as const);
    await page.goto(appUrl);
    await page.waitForSelector('.stage canvas', { timeout: 30000 });
    await page.waitForTimeout(1500);
    return { page, errors };
  };
  const saved = async (page: import('playwright').Page) => { await page.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 5000 }).catch(() => undefined); return JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.project.v1'))) ?? '{}') as Project; };
  const dialog = (page: import('playwright').Page) => page.locator('[role=dialog]:has(#pr-title)');
  const startRender = async (page: import('playwright').Page, which: string) => {
    await capture(page, 'Photo render');
    const d = dialog(page);
    await d.locator('#pr-which').selectOption(which);
    await d.locator('#pr-q').selectOption('quick');
    await d.locator('button.primary:has-text("Render")').click({ noWaitAfter: true });
    // Rendering has really begun (the scene set up, the first passes done), not just the dialog saying "0 of"
    await d.locator('text=/: [1-9][0-9]* of [0-9]+ passes/').waitFor({ timeout: 5 * 60_000 });
  };

  /* Cancel now during a batch, then restart */
  if (!process.env.ONLY_FRAMING) {
    let p = normalize(sampleProject());
    const shot = { id: 'shot-1', name: 'From the door', pos: [60, 60, 150] as [number, number, number], quat: [-0.1, 0, 0, 0.995] as [number, number, number, number], fov: 50, aspect: 1.6 };
    const good: Img = { id: 'good-1', url: png([200, 190, 170]), design: designKeyFor(p), shotId: 'shot-1' };
    p = { ...p, render: { ...(p.render ?? {}), shots: [shot], images: [{ ...good, kind: 'rendering', name: 'Photo render', note: 'From the door', at: 1, source: 'model', mood: 'day', pose: shot }] } } as Project;
    const { page, errors } = await open(p);
    await startRender(page, 'all');
    await dialog(page).locator('button:has-text("Cancel now")').evaluate((b) => (b as HTMLButtonElement).click(), undefined, { timeout: 120_000 });
    await dialog(page).locator('[role=status]:has-text("not kept")').waitFor({ timeout: 60000 });
    const after = (await saved(page)).render!.images as Img[];
    eq('Cancel now during a batch: nothing kept, and the earlier picture of that view is exactly as it was', `${after.length}|${after[0]?.id}|${after[0]?.url === good.url}`, '1|good-1|true');
    eq('…the dialog comes back (Done), not stuck rendering', await dialog(page).locator('button:has-text("Done")').count(), 1);
    eq('…and the WebGL context is let go (a fresh one can be made at once)', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), true);
    await dialog(page).locator('button:has-text("Done")').click();
    // Restart: the same batch, run to the end
    await startRender(page, 'all');
    await dialog(page).locator('[role=status]:has-text("saved in Present")').waitFor({ timeout: 10 * 60_000 });
    const re = (await saved(page)).render!.images as Img[];
    eq('restart after a cancel: one picture, in the earlier one’s place, newly rendered and stamped with the design; nothing late from the cancelled run', `${re.length}|${re[0]?.id}|${re[0]?.url !== good.url && re[0]?.url.startsWith('data:image/')}|${re[0]?.design === designKeyFor(normalize(await saved(page)))}`, '1|good-1|true|true');
    await dialog(page).locator('button:has-text("Done")').click();

    /* Stop after this one, with two views: the first finished and kept, the second not rendered */
    {
      const two = (await saved(page)).render!;
      await page.evaluate((sh) => { const k = 'cabinet-studio.project.v1'; const pr = JSON.parse(localStorage.getItem(k)!); pr.render.shots = [...pr.render.shots, sh]; localStorage.setItem(k, JSON.stringify(pr)); }, { ...shot, id: 'shot-2', name: 'Second view', pos: [100, 60, 150] });
      const added = await committed(page.context(), 'cabinet-studio.project.v1', (v) => !!v && JSON.parse(v).render?.shots?.length === 2);
      if (!added.ok) console.log('   (harness: the second view was not committed before the reload)');
      await page.reload(); await page.waitForSelector('.stage canvas', { timeout: 30000 }); await page.waitForTimeout(1500);
      const imgsBefore = two.images as Img[];
      await startRender(page, 'all');
      await dialog(page).locator('button:has-text("Stop after this one")').evaluate((b) => (b as HTMLButtonElement).click(), undefined, { timeout: 120_000 });
      await dialog(page).locator('[role=status]:has-text("saved in Present")').waitFor({ timeout: 10 * 60_000 });
      const st = (await dialog(page).locator('[role=status]').textContent()) ?? '';
      const after2 = (await saved(page)).render!.images as Img[];
      eq('Stop after this one, two views: the first finished and kept (in its earlier picture’s place), the second not rendered', `${/^1 picture saved/.test(st)}|${/1 not rendered/.test(st)}|${after2.length}|${after2.find((i) => i.shotId === 'shot-1')?.url !== imgsBefore.find((i) => i.shotId === 'shot-1')?.url}`, 'true|true|1|true');
      await dialog(page).locator('button:has-text("Done")').click();
      // Back to the one kept view for the tests that follow
      await page.evaluate(() => { const k = 'cabinet-studio.project.v1'; const pr = JSON.parse(localStorage.getItem(k)!); pr.render.shots = pr.render.shots.filter((x: { id: string }) => x.id !== 'shot-2'); localStorage.setItem(k, JSON.stringify(pr)); });
      await committed(page.context(), 'cabinet-studio.project.v1', (v) => !!v && JSON.parse(v).render?.shots?.length === 1);
      await page.reload(); await page.waitForSelector('.stage canvas', { timeout: 30000 }); await page.waitForTimeout(1500);
    }

    /* Ctrl+Z while a picture renders: the render dialog owns the keyboard (CS-654 W1), so the design behind it
       can't change and the picture is kept. (Before W1 the key reached the design; a design that changes while a
       picture is stored is still refused, as the save-sequence checks above show.) */
    await page.locator('#left-library').click(); // W5: the Library is a tab beside the Outline
    await page.locator('button.lib-item').first().click();
    await page.waitForTimeout(800);
    const before = (await saved(page)).render!.images as Img[];
    const cabsBefore = JSON.stringify((await saved(page)).cabinets);
    await startRender(page, 'all');
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })), undefined);
    await dialog(page).locator('[role=status]:has-text("saved in Present")').waitFor({ timeout: 10 * 60_000 });
    const raced = (await saved(page)).render!.images as Img[];
    eq('Ctrl+Z during a render: the dialog keeps the key, the design is unchanged, and the new picture is kept in place of the old', `${JSON.stringify((await saved(page)).cabinets) === cabsBefore}|${raced.length}|${raced[0]?.url !== before[0]?.url}`, 'true|1|true');
    await dialog(page).locator('button:has-text("Done")').click();

    /* A single picture: cancel keeps nothing; stop-and-keep shows the picture so far */
    await capture(page, 'Photo render');
    await dialog(page).locator('#pr-which').selectOption('this');
    await dialog(page).locator('#pr-q').selectOption('quick');
    await dialog(page).locator('button.primary:has-text("Render")').click({ noWaitAfter: true });
    await dialog(page).locator('text=/: [1-9][0-9]* of [0-9]+ passes/').waitFor({ timeout: 5 * 60_000 });
    await dialog(page).locator('button:has-text("Cancel now")').evaluate((b) => (b as HTMLButtonElement).click(), undefined, { timeout: 120_000 });
    await dialog(page).locator('text=Cancelled: nothing was kept').waitFor({ timeout: 60000 });
    eq('a single picture, Cancel now: nothing kept, the pictures as they were', ((await saved(page)).render!.images as Img[]).length, 1);
    await dialog(page).locator('button.primary:has-text("Render")').click({ noWaitAfter: true });
    await dialog(page).locator('text=/: [1-9][0-9]* of [0-9]+ passes/').waitFor({ timeout: 5 * 60_000 });
    await dialog(page).locator('button:has-text("Stop here and keep it")').evaluate((b) => (b as HTMLButtonElement).click(), undefined, { timeout: 120_000 });
    await dialog(page).locator('img[alt="Photo render"]').waitFor({ timeout: 60000 });
    eq('…Stop here and keep it: the picture so far is shown, to save or not (nothing saved yet)', ((await saved(page)).render!.images as Img[]).length, 1);
    eq('no script errors', errors.join(' / '), '');
    await page.close();
  }

  /* Composed views: a kitchen, a pantry in another room, furniture; kept views untouched */
  {
    const shots = process.env.SHOTS;
    const compose = async (page: import('playwright').Page, label: string) => {
      await capture(page, 'Photo render');
      await dialog(page).locator('#pr-which').selectOption('this');
      await dialog(page).locator(`button.mini:has-text("${label}")`).click();
      await page.waitForTimeout(500);
      const warn = await dialog(page).locator('.warn').count();
      if (warn) console.log(`   (warning shown: ${await dialog(page).locator('.warn').first().textContent()})`);
      await dialog(page).locator('button:has-text("Cancel")').first().click();
      await page.waitForTimeout(700);
      return warn;
    };
    const kept = [{ id: 'kept', name: 'By hand', pos: [10, 50, 20] as [number, number, number], quat: [0, 0.38, 0, 0.92] as [number, number, number, number], fov: 40, aspect: 1.6 }];
    const ellery = normalize(multiRoom());
    // A wide screen: the 3D view's shape is the picture's (a near-square view of a 12-foot run can't fit, and says so)
    const { page, errors } = await open({ ...ellery, render: { ...(ellery.render ?? {}), shots: kept } } as Project, 'design', { width: 2100, height: 1000 });
    const w1 = await compose(page, 'Straight on, eye level');
    if (shots) await page.locator('.stage').screenshot({ path: `${shots}/kitchen straight on.png` });
    await page.locator('[role=tab]', { hasText: 'Pantry' }).first().click();
    await page.waitForTimeout(1500);
    const w2 = await compose(page, 'Straight on, eye level');
    if (shots) await page.locator('.stage').screenshot({ path: `${shots}/pantry (another room) straight on.png` });
    eq('composed straight-on view of the kitchen (96" run, wide screen): all of it, no warning', w1, 0);
    // The sample pantry is a 72" × 60" walk-in with full-height cabinets: from 54" back, even a 70° lens sees only about 77" of their 96" (it would need ~77" of room). The composer frames that room's cabinets as well as the room allows and says part is cut off, rather than pretending
    eq('composed straight-on view of the pantry (another room, a 72" × 60" walk-in, tall cabinets): framed in that room at the widest lens, and says part is cut off', w2, 1);
    eq('…and the view kept by hand isn’t moved by composing', JSON.stringify((await saved(page)).render?.shots), JSON.stringify(kept));
    eq('no script errors (multi-room)', errors.join(' / '), '');
    await page.close();
    const nv = await open(normalize(furnitureJob()), 'design', { width: 2100, height: 1000 });
    const w3 = await compose(nv.page, 'Two-point corner');
    if (shots) await nv.page.locator('.stage').screenshot({ path: `${shots}/furniture corner.png` });
    eq('a furniture-only job: the composer finds the furniture (it had nothing to frame before 6.6a)', w3 === 0 && !(await nv.page.locator('text=Open the 3D view first').count()), true);
    eq('no script errors (furniture)', nv.errors.join(' / '), '');
    await nv.page.close();
  }
  await browser.close();
  console.log(failed ? `${failed} of ${failed + passed} render checks FAILED` : `All ${passed} render checks passed`);
  if (failed) process.exit(1);
})();
