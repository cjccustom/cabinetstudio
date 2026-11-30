// Representative renderings for the review presentations (6.4, CS-610): the fictional samples rendered
// by Cabinet Studio's own photo render in a test browser (the built app, its 3D view and "Photo render",
// software WebGL), the same way the owner makes them: compose a view, keep it, then render every kept
// view of every design. Nothing is drawn by hand or made by AI. The job as rendered (with its kept views
// and pictures) is saved to review-renders/<sample>.json for review:package.
//   npm run build:preview && npm run review:renders
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { multiRoom, furnitureJob } from './samples';
import { normalize } from '../../src/store';
import type { Project } from '../../src/model/types';
import type { Shot } from '../../src/model/rendering';
import * as THREE from 'three';

/** A kept view standing at `from`, looking at `to` (inches; y up), as the owner would turn the 3D view by hand. */
export function lookShot(id: string, name: string, from: [number, number, number], to: [number, number, number], fov = 45, aspect = 1.6): Shot {
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...from), new THREE.Vector3(...to), new THREE.Vector3(0, 1, 0));
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  return { id, name, pos: from, quat: [q.x, q.y, q.z, q.w], fov, aspect };
}

const OUT = resolve('review-renders');
const views = (process.env.VIEWS ?? 'Two-point corner,Straight on, eye level').split(',').map((s) => s.trim()).filter(Boolean).reduce<string[]>((a, s) => (s === 'eye level' ? [...a.slice(0, -1), `${a[a.length - 1]}, eye level`] : [...a, s]), []);

async function renderSample(browser: import('playwright').Browser, key: string, p: Project, moods: string[], poses?: Shot[]) {
  if (poses) p = { ...p, render: { ...(p.render ?? { images: [] } as never), shots: poses } };
  const page = await browser.newPage({ viewport: { width: 2100, height: 1000 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((proj) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('cabinet-studio.project.v1', JSON.stringify(proj)); localStorage.setItem('cabinet-studio.mode', 'design'); sessionStorage.setItem('seeded', '1'); } }, p);
  await page.goto(pathToFileURL(resolve('dist-preview/index.html')).href);
  await page.waitForSelector('.stage canvas', { timeout: 30000 });
  await page.waitForTimeout(2500);
  const dialog = page.locator('[role=dialog]:has(#pr-title)');
  for (const v of poses ? [] : views) {
    await page.click('button.render-view-btn:has-text("Photo render")');
    await dialog.locator(`button.mini:has-text("${v}")`).click();
    await page.waitForTimeout(600);
    await dialog.locator('button:has-text("Cancel")').click();
    await page.click('button.render-view-btn:has-text("Save this view")');
  }
  // Name the kept views as the owner would (the names show in the presentation)
  if (!poses) await page.evaluate((names) => { const k = 'cabinet-studio.project.v1'; const pr = JSON.parse(localStorage.getItem(k)!); pr.render.shots = pr.render.shots.map((s: { name: string }, i: number) => ({ ...s, name: names[i] ?? s.name })); localStorage.setItem(k, JSON.stringify(pr)); }, views.map((v) => (/corner/i.test(v) ? 'From the corner' : /straight/i.test(v) ? 'Straight on' : v)));
  await page.reload(); await page.waitForSelector('.stage canvas', { timeout: 30000 }); await page.waitForTimeout(2000);
  const alts = (p.alts?.length ?? 0) > 0;
  for (const mood of moods) {
    const t0 = Date.now();
    await page.click('button.render-view-btn:has-text("Photo render")');
    await dialog.locator('#pr-which').selectOption(alts ? 'alts' : 'all');
    await dialog.locator('#pr-mood').selectOption(mood);
    await dialog.locator('#pr-q').selectOption('quick');
    await dialog.locator('button.primary:has-text("Render")').click({ noWaitAfter: true });
    await dialog.locator('text=saved on the Rendering tab').waitFor({ timeout: 40 * 60_000 });
    await dialog.locator('button:has-text("Done")').click();
    console.log(`${key}: ${mood} renders in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.project.v1'))) ?? '{}') as Project;
  await page.close();
  if (errors.length) throw new Error(`${key}: script errors: ${errors.join(' / ')}`);
  const render = saved.render!;
  // The job as rendered (its ids and design keys), so the presentation is made from the very design the pictures show
  writeFileSync(resolve(OUT, `${key}.json`), JSON.stringify({ made: 'Cabinet Studio photo render (Quick preview), in a test browser with software WebGL', project: saved }));
  console.log(`${key}: ${render.images.length} renderings of ${render.shots?.length} views`);
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const browser = await chromium.launch();
  const only = process.env.ONLY;
  // The internal alternative is rendered too (the owner renders every design); the presentation leaves it out
  if (!only || only === 'ellery') await renderSample(browser, 'ellery', normalize(multiRoom()), (process.env.MOODS ?? 'day,evening').split(','));
  if (!only || only === 'novak') await renderSample(browser, 'novak', normalize(furnitureJob()), (process.env.MOODS ?? 'day,evening').split(','), [
    // Standing in the dining room at eye level: the furniture builder places the pieces in the middle of the room
    lookShot('shot-novak-corner', 'From the corner', [174, 64, 158], [84, 20, 64], 52),
    lookShot('shot-novak-end', 'From the other side', [8, 60, 156], [98, 20, 66], 52),
  ]);
  await browser.close();
})();
