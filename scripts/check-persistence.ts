// W8 (CS-658, CS-655): does what is saved on this device stay saved? Served over http (scripts/persist.ts),
// with every write proven committed from a second page before any reload, so a failure here is the app's
// or the browser's, and says which. Repeated, so an intermittent loss would show.
//   npm run build:preview && npm run check:persistence
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { committed, reloadKeeping, seedOnLoad, serveBuild } from './persist';

const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
const PROJECT = 'cabinet-studio.project.v1', PREFS = 'cabinet-studio.workspace.v1';
const ROUNDS = Number(process.env.ROUNDS ?? 5);
let failed = 0, passed = 0;
const ok = (c: boolean, what: string) => { if (c) passed++; else failed++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
const timings: number[] = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const url = await serveBuild(ctx);
const page = await ctx.newPage();
page.on('dialog', (d) => void d.accept());
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?graphics=2d`);
await page.waitForSelector('.topbar');
await page.click('.rail [data-ws=project]'); await page.click('[role=tab][data-mode=design]');
await page.locator('.st-view').click(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
const nameField = async () => {
  if (!(await page.locator('#proj-name').count())) await page.locator('.isec-head', { hasText: /^Project$/ }).click();
  return page.locator('#proj-name');
};

// 1. A design edit is committed, survives a reload and is shown — every round
const verdicts: string[] = [];
for (let i = 1; i <= ROUNDS; i++) {
  const name = `Persistence check ${i} ${Date.now() % 100000}`;
  await (await nameField()).fill(name);
  const r = await reloadKeeping(page, PROJECT, (v) => !!v && JSON.parse(v).name === name,
    async () => { await page.waitForSelector('.topbar'); return (await page.locator('.crumbs .job').innerText()) === name; });
  verdicts.push(r.verdict); timings.push(r.commitMs);
}
ok(verdicts.every((v) => v === 'ok'), `a design edit is committed, kept through a reload and shown, ${ROUNDS} of ${ROUNDS} times (${[...new Set(verdicts)].join('; ')})`);
const slowest = Math.max(...timings);
ok(slowest < 1000, `each edit reached the browser's storage within 1 s (slowest ${slowest} ms, as read from a second page)`);

// 2. Workspace preferences (the W3 "folded panels stay folded" case) — every round
await page.click('.rail [data-ws=project]'); await page.click('[role=tab][data-mode=design]');
const prefVerdicts: string[] = [];
for (let i = 1; i <= ROUNDS; i++) {
  await page.locator('.st-view').click(); await page.keyboard.press('Escape');
  const wasOpen = !(await page.locator('.app.left-closed').count());
  await page.keyboard.press('[');
  const want = !wasOpen;
  const r = await reloadKeeping(page, PREFS, (v) => !!v && JSON.parse(v).leftOpen === want,
    async () => { await page.waitForSelector('.topbar'); return !!(await page.locator('.app.left-closed').count()) === !want; });
  prefVerdicts.push(r.verdict);
}
ok(prefVerdicts.every((v) => v === 'ok'), `the left panel's open/shut state is kept through a reload, ${ROUNDS} of ${ROUNDS} times (${[...new Set(prefVerdicts)].join('; ')})`);
if (await page.locator('.app.left-closed').count()) await page.keyboard.press('[');

// 3. Data put in place before the app starts is read, not raced (the browser-design cover-note case)
const notes = Array.from({ length: 120 }, (_, i) => `Note line ${i + 1}: verify this on site before fabrication.`).join('\n');
const cur = JSON.parse((await committed(ctx, PROJECT, (v) => !!v)).value!);
await seedOnLoad(page, PROJECT, { ...cur, drawings: { ...(cur.drawings ?? {}), notes } });
await page.reload(); await page.waitForSelector('.topbar');
await (await nameField()).fill(`${cur.name} (seeded)`);
const seeded = await committed(ctx, PROJECT, (v) => !!v && /Note line 120/.test(v) && /\(seeded\)/.test(v));
ok(seeded.ok, 'seeded data is read by the app and kept by its next save (no race with the autosave)');
await page.reload(); await page.waitForSelector('.topbar');
ok(/Note line 120/.test((await committed(ctx, PROJECT, (v) => !!v)).value ?? ''), 'and it is still there after a second reload (the seed runs once)');

// 4. Two windows: a save in the other one is noticed here
const other = await ctx.newPage();
await other.goto(`${url}?graphics=2d`); await other.waitForSelector('.topbar');
await other.click('.rail [data-ws=project]'); await other.click('[role=tab][data-mode=design]');
if (!(await other.locator('#proj-name').count())) await other.locator('.isec-head', { hasText: /^Project$/ }).click();
await other.locator('#proj-name').fill('Edited in the other window');
await page.waitForSelector('.save-status :text("Changed in another window")', { timeout: 5000 }).catch(() => undefined);
ok(await page.locator('.save-status', { hasText: 'Changed in another window' }).count() === 1, 'a save in another window shows "Changed in another window" here');
ok(await other.locator('.save-status', { hasText: 'Changed in another window' }).count() === 0, 'the window that saved shows no warning');
// W9 stage 6: a change here no longer saves over the other window's newer copy; it is kept aside until chosen
const stored = async () => JSON.parse((await page.evaluate((k) => localStorage.getItem(k), PROJECT)) ?? '{}');
const snaps = async () => JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.snapshots.v1'))) ?? '[]') as { reason: string; json: string }[];
await (await nameField()).fill('Edited here, after the other window');
await page.waitForTimeout(400);
ok((await stored()).name === 'Edited in the other window', 'a change in the stale window does not save over the other window’s newer copy');
ok(await page.locator('.save-status', { hasText: 'not saved here' }).count() === 1 && await page.locator('.save-status button', { hasText: 'Use the newer version' }).count() === 1, 'the stale window says it isn’t saving and offers both versions');
ok((await snaps()).some((x) => /another window saved first/.test(x.reason) && JSON.parse(x.json).name === 'Edited here, after the other window'), 'this window’s unsaved work is kept as a recovery copy');
ok(JSON.parse((await page.evaluate(() => localStorage.getItem('cabinet-studio.unsaved-window.v1'))) ?? '{}').project?.name === 'Edited here, after the other window', '…and its latest version is kept aside too');
await page.locator('.save-status button', { hasText: 'Use the newer version' }).click(); await page.waitForTimeout(400);
ok((await (await nameField()).inputValue()) === 'Edited in the other window' && (await stored()).name === 'Edited in the other window' && await page.locator('.save-status', { hasText: 'Changed in another window' }).count() === 0, '“Use the newer version” loads the other window’s copy; nothing is overwritten');
ok((await snaps()).some((x) => JSON.parse(x.json).name === 'Edited here, after the other window'), '…and this window’s version stays in the recovery copies (no data lost)');
await (await nameField()).fill('Saved normally afterwards'); await page.waitForTimeout(300);
ok((await stored()).name === 'Saved normally afterwards', 'after choosing, this window saves normally again');
// The other way: keep this window's version, explicitly
ok(await other.locator('.save-status', { hasText: 'Changed in another window' }).count() === 1, 'the other window, now the stale one, is told in turn');
await other.reload(); await other.waitForSelector('.topbar');
await other.click('.rail [data-ws=project]'); await other.click('[role=tab][data-mode=design]');
if (!(await other.locator('#proj-name').count())) await other.locator('.isec-head', { hasText: /^Project$/ }).click();
await other.locator('#proj-name').fill('Other window, second edit'); await page.waitForTimeout(400);
await (await nameField()).fill('This window wins'); await page.waitForTimeout(400);
ok((await stored()).name === 'Other window, second edit', 'a second conflict is refused the same way');
await page.locator('.save-status button', { hasText: 'Keep this window’s' }).click(); await page.locator('.save-status button', { hasText: 'Save over it' }).click(); await page.waitForTimeout(300);
ok((await stored()).name === 'This window wins' && await page.locator('.save-status', { hasText: 'not saved here' }).count() === 0, '“Keep this window’s” saves over it only when asked (confirmed)');
await other.close();

// 4b. Truly simultaneous saves (CS-660): two windows change the design in the same millisecond, many times,
// in each way a browser can offer: the IndexedDB register; the Web Locks API alone (no IndexedDB); and neither.
// With coordination no window may believe it saved while its change is gone: a change is either the stored copy,
// or its window says so and keeps the work. With neither (RC2) saving fails closed: the stored copy is never
// written, both windows say saving is paused, and each keeps its change as its own draft.
const openName = async (pg: typeof page) => {
  await pg.click('.rail [data-ws=project]'); await pg.click('[role=tab][data-mode=design]');
  if (!(await pg.locator('#proj-name').count())) await pg.locator('.isec-head', { hasText: /^Project$/ }).click();
};
const fireAt = (pg: typeof page, at: number, name: string) => pg.evaluate(({ at, name }) => new Promise<void>((done) => {
  const el = document.querySelector('#proj-name') as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  const go = () => { set.call(el, name); el.dispatchEvent(new Event('input', { bubbles: true })); done(); };
  const spin = () => { if (Date.now() >= at) go(); else if (at - Date.now() > 4) setTimeout(spin, at - Date.now() - 3); else queueMicrotask(spin); };
  spin();
}), { at, name });
type Mode = 'register' | 'locks' | 'unlocked';
async function simultaneous(mode: Mode, rounds: number) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await serveBuild(c);
  if (mode !== 'register') await c.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: undefined }); });
  if (mode === 'unlocked') await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'locks', { get: () => undefined }); });
  const a = await c.newPage(), b = await c.newPage();
  let lost = 0, bothBlocked = 0, oneWinner = 0, notKept = 0, written = 0, paused = 0;
  for (let r = 0; r < rounds; r++) {
    for (const pg of [a, b]) { await (r ? pg.reload() : pg.goto(`${url}?graphics=2d`)); await pg.waitForSelector('.topbar'); await openName(pg); }
    await a.waitForTimeout(150);
    const at = Date.now() + 300;
    await Promise.all([fireAt(a, at, `Round ${r} A`), fireAt(b, at, `Round ${r} B`)]);
    await a.waitForTimeout(900);
    if (mode === 'unlocked') {
      const st = await a.evaluate((k) => localStorage.getItem(k), PROJECT);
      if (st && /Round \d+ [AB]/.test(JSON.parse(st).name)) written++;
      for (const [pg, n] of [[a, `Round ${r} A`], [b, `Round ${r} B`]] as const) {
        const draft = await pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cabinet-studio.unconfirmed.')).map((k) => localStorage.getItem(k) ?? '').join());
        if (await pg.locator('.save-status', { hasText: 'Saving paused' }).count()) paused++;
        if (!draft.includes(n)) notKept++;
      }
      continue;
    }
    const storedName = JSON.parse((await a.evaluate((k) => localStorage.getItem(k), PROJECT)) ?? '{}').name;
    const refused = async (pg: typeof page) => (await pg.locator('.save-status', { hasText: 'not saved here' }).count()) === 1;
    const ra = await refused(a), rb = await refused(b);
    if ((storedName !== `Round ${r} A` && !ra) || (storedName !== `Round ${r} B` && !rb)) lost++;
    // A refused window's work is kept aside (the unsaved-window copy or a recovery snapshot)
    const aside = await a.evaluate(() => (localStorage.getItem('cabinet-studio.unsaved-window.v1') ?? '') + (localStorage.getItem('cabinet-studio.snapshots.v1') ?? ''));
    for (const [rf, n] of [[ra, `Round ${r} A`], [rb, `Round ${r} B`]] as const) if (rf && !aside.includes(n)) notKept++;
    if (ra && rb) bothBlocked++;
    if ((storedName === `Round ${r} A`) !== (storedName === `Round ${r} B`) && ra !== rb) oneWinner++;
  }
  await c.close();
  return { lost, bothBlocked, oneWinner, notKept, written, paused };
}
{
  const R = 12;
  for (const [mode, label] of [['register', 'with the IndexedDB register'], ['locks', 'without IndexedDB (Web Locks)']] as const) {
    const res = await simultaneous(mode, R);
    ok(res.lost === 0 && res.notKept === 0, `simultaneous saves ${label}: no change lost without its window being told, and every refused change kept (${R} rounds, lost ${res.lost}, not kept ${res.notKept})`);
    ok(res.oneWinner === R && res.bothBlocked === 0, `…${label}: exactly one window's save is kept each round and only the other is refused (${res.oneWinner}/${R})`);
  }
  const res = await simultaneous('unlocked', R);
  ok(res.written === 0 && res.paused === 2 * R && res.notKept === 0, `simultaneous saves with neither: fail closed, the stored copy is never written, both windows say saving is paused, and each keeps its change as its draft (${R} rounds, written ${res.written}, paused ${res.paused}/${2 * R}, not kept ${res.notKept})`);
}

// 4c. Interruption, failed writes and recovery (CS-660, integration)
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await serveBuild(c);
  const settled = (pg: typeof page) => pg.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 10000 }).catch(() => undefined);
  const open = async () => { const pg = await c.newPage(); await pg.goto(`${url}?graphics=2d`); await pg.waitForSelector('.topbar'); await openName(pg); return pg; };
  const shownName = async (pg: typeof page) => pg.locator('#proj-name').inputValue();
  // The window closes the instant after a change: the unload write keeps it
  let p1 = await open();
  await p1.locator('#proj-name').fill('Closed straight after');
  await p1.close({ runBeforeUnload: true });
  let p2 = await open();
  await p2.waitForFunction(() => (document.querySelector('#proj-name') as HTMLInputElement)?.value === 'Closed straight after', undefined, { timeout: 4000 }).catch(() => undefined);
  ok(await shownName(p2) === 'Closed straight after', `a change made the instant before the window closed is there when the design is opened again (${await shownName(p2)})`);
  // A save the register committed but the window never wrote to the working copy (it stopped in between):
  // completed when the app next starts, with what was showing kept as a recovery snapshot
  await settled(p2);
  // The continued change is saved through the coordinated path a moment after start (pagehide writes nothing)
  await p2.waitForFunction(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? 'null')?.name === 'Closed straight after', undefined, { timeout: 5000 }).catch(() => undefined);
  const planted = await p2.evaluate(async () => {
    const cur = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!);
    const content = JSON.stringify({ ...cur, name: 'Committed, never mirrored' });
    const tok = (text: string) => { let h1 = 0x811c9dc5, h2 = 0x01000193; for (let i = 0; i < text.length; i++) { const ch = text.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 16777619); h2 = Math.imul(h2 ^ ch, 2246822507) + (h1 >>> 7); } return `${text.length.toString(36)}-${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`; };
    const db: IDBDatabase = await new Promise((res, rej) => { const q = indexedDB.open('cabinet-studio.save-register', 1); q.onupgradeneeded = () => q.result.createObjectStore('head'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    await new Promise<void>((res, rej) => { const t = db.transaction('head', 'readwrite'); t.objectStore('head').put({ token: tok(content), at: Date.now(), content }, 'project'); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    db.close();
    return localStorage.getItem('cabinet-studio.project.token') === tok(localStorage.getItem('cabinet-studio.project.v1')!);
  });
  await p2.close();
  p2 = await open();
  await settled(p2);
  const after = await p2.evaluate(() => [JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!).name, localStorage.getItem('cabinet-studio.snapshots.v1') ?? ''] as const);
  ok(planted && after[0] === 'Committed, never mirrored' && await shownName(p2) === 'Committed, never mirrored', `an interrupted save is completed on the next start: stored and shown (${after[0]})`);
  ok(((JSON.parse(after[1] || '[]') as { json: string }[]).some((x) => JSON.parse(x.json).name === 'Closed straight after')), 'what was showing before is kept as a recovery snapshot');
  await p2.locator('#proj-name').fill('Saving normally again'); await settled(p2);
  ok(JSON.parse((await p2.evaluate(() => localStorage.getItem('cabinet-studio.project.v1')))!).name === 'Saving normally again', 'after completing it, saving carries on normally (no lasting conflict)');
  // A failed write (storage full): said on screen, the claim given back, then saving recovers in this window and another
  await p2.evaluate(() => {
    const real = Storage.prototype.setItem;
    (window as unknown as { __real: typeof real }).__real = real;
    Storage.prototype.setItem = function (k: string, v: string) { if (k === 'cabinet-studio.project.v1' && (window as unknown as { __full?: boolean }).__full) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } return real.call(this, k, v); };
    (window as unknown as { __full?: boolean }).__full = true;
  });
  await p2.locator('#proj-name').fill('Written while full'); await settled(p2);
  const fullStatus = await p2.locator('.save-status').innerText();
  ok(/Not kept on this device/.test(fullStatus) && JSON.parse((await p2.evaluate(() => localStorage.getItem('cabinet-studio.project.v1')))!).name === 'Saving normally again', `a failed write is said on screen and leaves the last good copy intact (${fullStatus.replace(/\s+/g, ' ')})`);
  const p3 = await open();
  await p3.locator('#proj-name').fill('Other window after the failure'); await settled(p3);
  ok(JSON.parse((await p3.evaluate(() => localStorage.getItem('cabinet-studio.project.v1')))!).name === 'Other window after the failure' && !(await p3.locator('.save-status', { hasText: 'not saved here' }).count()), 'another window can still save after the failed write (the claim was given back)');
  await p2.evaluate(() => { (window as unknown as { __full?: boolean }).__full = false; });
  await p2.locator('#proj-name').fill('Written after space was freed'); await settled(p2);
  const refusedNow = await p2.locator('.save-status', { hasText: 'not saved here' }).count();
  const aside = await p2.evaluate(() => (localStorage.getItem('cabinet-studio.unsaved-window.v1') ?? '') + (localStorage.getItem('cabinet-studio.snapshots.v1') ?? ''));
  ok(refusedNow === 1 && aside.includes('Written after space was freed'), 'the first window, now behind the other, is refused rather than saving over it, and its change is kept');
  await c.close();
}

// 4c'. A window that closed before its save was confirmed (no-register modes): its kept copy becomes a recovery snapshot
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await serveBuild(c);
  await c.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: undefined }); });
  const pg = await c.newPage(); await pg.goto(`${url}?graphics=2d`); await pg.waitForSelector('.topbar'); await openName(pg);
  await pg.waitForFunction(() => !document.querySelector('.save-status[data-saving]'));
  await pg.evaluate(() => {
    const cur = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!);
    localStorage.setItem('cabinet-studio.unconfirmed.gone1234', JSON.stringify({ at: Date.now(), project: { ...cur, name: 'Never confirmed' } }));
    localStorage.setItem('cabinet-studio.unconfirmed.same5678', JSON.stringify({ at: Date.now(), project: cur }));
  });
  await pg.reload(); await pg.waitForSelector('.topbar');
  const left = await pg.evaluate(() => [Object.keys(localStorage).filter((k) => /unconfirmed\.(gone1234|same5678)/.test(k)).length, ((JSON.parse(localStorage.getItem('cabinet-studio.snapshots.v1') ?? '[]') as { json: string; reason: string }[]).filter((x) => /closed before its save/.test(x.reason)).map((x) => JSON.parse(x.json).name))] as const);
  ok(left[0] === 0 && left[1].join() === 'Never confirmed', `an unconfirmed change from a closed window is kept as a recovery snapshot; one already saved is just cleared (${JSON.stringify(left)})`);
  await pg.locator('#proj-name').fill('Saved and confirmed');
  await pg.waitForTimeout(800);
  const mine = await pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cabinet-studio.unconfirmed.')).length);
  ok(mine === 0, `a confirmed save leaves no unconfirmed copy behind (${mine})`);
  await c.close();
}

// 4e. RC2: fail closed, and every save boundary interrupted. A boundary is simulated by planting exactly what a
// window that stopped there leaves behind (or by closing it without unload handlers), then starting a new window.
{
  const settled = (pg: typeof page) => pg.waitForFunction(() => !document.querySelector('.save-status[data-saving]'), undefined, { timeout: 10000 }).catch(() => undefined);
  const storedOf = async (pg: typeof page) => JSON.parse((await pg.evaluate((k) => localStorage.getItem(k), PROJECT)) ?? '{}');
  const snapNames = async (pg: typeof page) => (JSON.parse((await pg.evaluate(() => localStorage.getItem('cabinet-studio.snapshots.v1'))) ?? '[]') as { json: string }[]).map((x) => JSON.parse(x.json).name as string);
  const drafts = async (pg: typeof page) => pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cabinet-studio.unconfirmed.')).map((k) => JSON.parse(localStorage.getItem(k)!).project.name as string));
  const shown = (pg: typeof page, name: string) => pg.waitForFunction((n) => (document.querySelector('#proj-name') as HTMLInputElement)?.value === n, name, { timeout: 4000 }).then(() => true, () => false);

  // Fail closed: neither IndexedDB nor Web Locks
  {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await serveBuild(c);
    await c.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { value: undefined }); Object.defineProperty(Navigator.prototype, 'locks', { get: () => undefined }); });
    const a = await c.newPage(); await a.goto(`${url}?graphics=2d`); await a.waitForSelector('.topbar'); await openName(a);
    const before = (await storedOf(a)).name;
    await a.locator('#proj-name').fill('Held in this window'); await a.waitForTimeout(500);
    ok((await storedOf(a)).name === before && await a.locator('.save-status', { hasText: 'Saving paused' }).count() === 1 && (await drafts(a)).includes('Held in this window'),
      `without coordination the last good copy is left alone (${before}), the window says saving is paused, and the change is its draft`);
    const other = await c.newPage(); await other.goto(`${url}?graphics=2d`); await other.waitForSelector('.topbar'); await openName(other); await other.waitForTimeout(600);
    ok((await drafts(other)).includes('Held in this window') && (await storedOf(other)).name === before, 'a second window started meanwhile leaves the open window’s draft alone (its heartbeat says it is open)');
    await other.close();
    await a.close({ runBeforeUnload: true });
    const b = await c.newPage(); await b.goto(`${url}?graphics=2d`); await b.waitForSelector('.topbar'); await openName(b);
    ok(await shown(b, 'Held in this window') && (await storedOf(b)).name === before, 'opened again after closing, the draft is continued in the window, still without writing the shared copy');
    await c.close();
  }

  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await serveBuild(c);
  const open = async () => { const pg = await c.newPage(); await pg.goto(`${url}?graphics=2d`); await pg.waitForSelector('.topbar'); await openName(pg); return pg; };
  let pg = await open(); await settled(pg);
  // Boundary 1: the change was made and its draft written, but the window died before the save was decided
  await pg.locator('#proj-name').fill('Died before the save'); await pg.close(); // no unload handlers: like a crash
  pg = await open();
  ok(await shown(pg, 'Died before the save'), 'boundary 1, stopped after the change but before its save: continued on the next start');
  await settled(pg);
  await pg.waitForFunction(() => JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? 'null')?.name === 'Died before the save'
    && !Object.keys(localStorage).some((k) => k.startsWith('cabinet-studio.unconfirmed.')), undefined, { timeout: 5000 }).catch(() => undefined);
  { const n = (await storedOf(pg)).name, d = await drafts(pg);
    ok(n === 'Died before the save' && d.length === 0, `…and saved through the coordinated path, leaving no draft (${n}; ${JSON.stringify(d)})`); }
  // Boundary 1': same, but another window saved in between: never written over the newer copy, kept as a recovery copy
  await pg.evaluate(({ k }) => {
    const cur = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!);
    localStorage.setItem(k, JSON.stringify({ at: Date.now(), bases: ['an-older-copy'], project: { ...cur, name: 'Built on an older copy' } }));
  }, { k: 'cabinet-studio.unconfirmed.zz000001' });
  await pg.close(); pg = await open(); await pg.waitForTimeout(800);
  { const n = (await storedOf(pg)).name, sn = await snapNames(pg), d = await drafts(pg);
    ok(n === 'Died before the save' && sn.includes('Built on an older copy') && d.length === 0,
      `a draft built on an older copy than the stored one is kept as a recovery copy and never written over the newer copy (${n}; ${JSON.stringify(sn)}; ${JSON.stringify(d)})`); }
  // Boundary 2: committed in the register, mirror never written: covered in 4c (completed at start)
  // Boundary 3: mirror written, its marker not (stopped between the two writes)
  await settled(pg);
  await pg.evaluate(() => localStorage.setItem('cabinet-studio.project.token', 'stale-marker'));
  await pg.close(); pg = await open(); await settled(pg);
  await pg.locator('#proj-name').fill('After a stale marker'); await settled(pg);
  ok((await storedOf(pg)).name === 'After a stale marker' && !(await pg.locator('.save-status', { hasText: 'not saved here' }).count()), 'boundary 3, mirror written but not its marker: the stored copy is read and saving carries on');
  // Boundary 4: saved, draft not yet dropped
  await pg.evaluate(() => { const cur = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!); localStorage.setItem('cabinet-studio.unconfirmed.zz000002', JSON.stringify({ at: Date.now(), bases: ['x'], project: cur })); });
  const snapsBefore = (await snapNames(pg)).length;
  await pg.close(); pg = await open(); await pg.waitForTimeout(800);
  ok((await drafts(pg)).length === 0 && (await snapNames(pg)).length === snapsBefore, 'boundary 4, saved but its draft not yet dropped: the draft is cleared, no duplicate recovery copy');
  // A window that is open (holds its window lock) keeps its draft even while another starts
  await pg.evaluate(() => {
    const cur = JSON.parse(localStorage.getItem('cabinet-studio.project.v1')!);
    localStorage.setItem('cabinet-studio.unconfirmed.zzlive01', JSON.stringify({ at: Date.now(), bases: ['x'], project: { ...cur, name: 'Open window’s draft' } }));
    void (navigator as unknown as { locks: { request: (n: string, o: object, f: () => Promise<void>) => Promise<void> } }).locks.request('cabinet-studio.window.zzlive01', { mode: 'exclusive' }, () => new Promise(() => undefined));
  });
  const second = await open(); await second.waitForTimeout(800);
  ok((await drafts(second)).includes('Open window’s draft'), 'a draft whose window is still open (its window lock is held) is left alone by a window starting');
  await second.close();
  await c.close();
}

// 4d. A register record left by the previous build (token only, no content) doesn't stop or alter saving
{
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await serveBuild(c);
  const pg = await c.newPage(); await pg.goto(`${url}?graphics=2d`); await pg.waitForSelector('.topbar'); await openName(pg);
  await pg.waitForFunction(() => !document.querySelector('.save-status[data-saving]'));
  await pg.evaluate(async () => {
    const tok = localStorage.getItem('cabinet-studio.project.token');
    const db: IDBDatabase = await new Promise((res, rej) => { const q = indexedDB.open('cabinet-studio.save-register', 1); q.onupgradeneeded = () => q.result.createObjectStore('head'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    await new Promise<void>((res) => { const t = db.transaction('head', 'readwrite'); t.objectStore('head').put({ token: tok, at: 1 }, 'project'); t.oncomplete = () => res(); });
    db.close();
  });
  await pg.reload(); await pg.waitForSelector('.topbar'); await openName(pg);
  await pg.locator('#proj-name').fill('After the old record');
  await pg.waitForFunction(() => !document.querySelector('.save-status[data-saving]'));
  ok(JSON.parse((await pg.evaluate(() => localStorage.getItem('cabinet-studio.project.v1')))!).name === 'After the old record', 'a register record from the previous build is read and saving carries on');
  await c.close();
}

// 5. Storage that refuses writes: said on screen, never silently
const blocked = await ctx.newPage();
await blocked.addInitScript(() => {
  const real = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string) { if (k === 'cabinet-studio.project.v1' && (window as unknown as { __full?: boolean }).__full) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } return real.call(this, k, v); };
});
await blocked.goto(`${url}?graphics=2d`); await blocked.waitForSelector('.topbar');
await blocked.evaluate(() => { (window as unknown as { __full?: boolean }).__full = true; });
await blocked.click('.rail [data-ws=project]'); await blocked.click('[role=tab][data-mode=design]');
if (!(await blocked.locator('#proj-name').count())) await blocked.locator('.isec-head', { hasText: /^Project$/ }).click();
await blocked.locator('#proj-name').fill('Not kept');
await blocked.waitForSelector('.save-status :text("Not kept on this device")', { timeout: 3000 }).catch(() => undefined);
ok(await blocked.locator('.save-status', { hasText: 'Not kept on this device' }).count() === 1, 'a full device says "Not kept on this device" instead of losing the change silently');
await blocked.close();

ok(errors.length === 0, `no page errors (${errors.slice(0, 2).join(' | ')})`);
await browser.close();
console.log(`Commit times (ms, ${timings.length} edits): ${timings.join(', ')}`);
console.log(failed ? `${failed} of ${failed + passed} persistence checks FAILED` : `All ${passed} persistence checks passed`);
if (failed) process.exit(1);
