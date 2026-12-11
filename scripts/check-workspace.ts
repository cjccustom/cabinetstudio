// W0 (CS-654): the workspace preferences and the action list, without a browser.
//   npm run check:workspace
import { parsePrefs, defaultPrefs, LIMITS, autoLayout, panelLayout, fitPanels, MIN_STAGE, usePrefs } from '../src/ui/workspacePrefs';
import { actions, action, actionForKey, keyMatches, keyText, shortcutSheet, tooltip, workspaces, designViews } from '../src/ui/actions';
import { useStore } from '../src/store';

let failed = 0, passed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── Preferences ──────────────────────────────────────────────────────────────
check('nothing stored gives the defaults', eq(parsePrefs(null), defaultPrefs));
check('unreadable JSON gives the defaults', eq(parsePrefs('{nope'), defaultPrefs));
check('an array or a number gives the defaults', eq(parsePrefs('[1,2]'), defaultPrefs) && eq(parsePrefs('7'), defaultPrefs));
check('the Recent list keeps known ids, no repeats, at most 8', JSON.stringify(parsePrefs(JSON.stringify({ recent: ['preset:a', 'preset:a', 7, 'bad id!', ...Array.from({ length: 12 }, (_, i) => `x${i}`)] })).recent) === JSON.stringify(['preset:a', 'x0', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6']));
check('panels follow the window until set: 1440 → 248/316, 1280 → 232/300, 1100 → outline folded', JSON.stringify([autoLayout(1440), autoLayout(1280), autoLayout(1100)].map((a) => [a.left, a.right, a.leftOpen, a.rightOpen])) === JSON.stringify([[248, 316, true, true], [232, 300, true, true], [232, 300, false, true]]));
check('a width or open state the person set wins over the window', (() => { const l = panelLayout({ ...defaultPrefs, leftWidth: 300, leftOpen: true }, 1100); return l.left === 300 && l.leftOpen && l.right === 300; })());
check('focus mode closes both panels whatever they were', (() => { const l = panelLayout({ ...defaultPrefs, leftOpen: true, rightOpen: true, focus: true }, 1512); return !l.leftOpen && !l.rightOpen; })());
{
  const fit = (w: number, set: Partial<typeof defaultPrefs> = {}) => fitPanels(panelLayout({ ...defaultPrefs, ...set }, w), w);
  const stage = (w: number, l: ReturnType<typeof fit>) => w - 48 - (l.leftOpen ? l.left : 0) - (l.rightOpen ? l.right : 0);
  const sizes = [1024, 1100, 1180, 1280, 1366, 1440, 1512, 1728];
  check(`with the widest panels set, the view keeps ${MIN_STAGE} px at every desktop width`, sizes.every((w) => stage(w, fit(w, { leftWidth: 360, rightWidth: 440, leftOpen: true, rightOpen: true })) >= MIN_STAGE), sizes.map((w) => stage(w, fit(w, { leftWidth: 360, rightWidth: 440, leftOpen: true, rightOpen: true }))).join(' '));
  const wide = { leftWidth: 360, rightWidth: 440, leftOpen: true, rightOpen: true };
  const at = (w: number) => { const l = fit(w, wide); return `${l.leftOpen ? l.left : 'folded'}/${l.right}`; };
  check('panels give way in order: the left narrows as needed, then the right, then the left folds', at(1180) === '272/440' && at(1024) === '200/356' && at(900) === 'folded/280', `${at(1180)} ${at(1024)} ${at(900)}`);
  check('the automatic layout leaves the view at least 668 px at 1280 and 1440', stage(1280, fit(1280)) >= 668 && stage(1440, fit(1440)) >= 668, `${stage(1280, fit(1280))}, ${stage(1440, fit(1440))}`);
  check('phones and iPad portrait stack the panels (no fitting)', JSON.stringify(fit(820, { leftWidth: 360 })) === JSON.stringify(panelLayout({ ...defaultPrefs, leftWidth: 360 }, 820)));
}
check('a later version is not guessed at', eq(parsePrefs(JSON.stringify({ version: 2, leftWidth: 300 })), defaultPrefs));
{
  const p = parsePrefs(JSON.stringify({ leftWidth: 9999, rightWidth: 10, leftOpen: 'yes', focus: true, addCategory: 'wall' }));
  check('widths are held to their limits', p.leftWidth === LIMITS.left[1] && p.rightWidth === LIMITS.right[0], `${p.leftWidth}, ${p.rightWidth}`);
  check('a wrong type falls back for that field only (an unknown open/closed means automatic)', p.leftOpen === null && p.focus === true && p.addCategory === 'wall');
}
check('a width that is not a number falls back', parsePrefs(JSON.stringify({ leftWidth: 'wide', rightWidth: null })).leftWidth === defaultPrefs.leftWidth);
check('fractional widths are rounded', parsePrefs(JSON.stringify({ leftWidth: 250.6 })).leftWidth === 251);
{
  const p = parsePrefs(JSON.stringify({ sections: { size: true, openings: false, bad: 'x', 'has space': true }, lastStage: { project: 'design', shop: 5, '<script>': 'x' } }));
  check('sections keep only on/off values with plain ids', eq(p.sections, { size: true, openings: false }), JSON.stringify(p.sections));
  check('last stages keep only plain ids', eq(p.lastStage, { project: 'design' }), JSON.stringify(p.lastStage));
}
check('the old "show every setting" key is carried over', parsePrefs(null, '1').sidebarAll === true && parsePrefs(null, '0').sidebarAll === false);
check('the new preference wins over the old key', parsePrefs(JSON.stringify({ sidebarAll: false }), '1').sidebarAll === false);
check('the quote total shows by default (D4)', defaultPrefs.showPrice === true);
check('nothing in the preferences is project data', !Object.keys(defaultPrefs).some((k) => ['cabinets', 'room', 'settings', 'name'].includes(k)));

// ── The action list ──────────────────────────────────────────────────────────
const ids = actions.map((a) => a.id);
check('action ids are unique', new Set(ids).size === ids.length);
check('every action has a label, a group and a place', actions.every((a) => a.label.trim() && a.group && a.where.length > 0));
// Command search favorites are stored by id: the ids it had before W0 must still exist
const before = ['act:undo', 'act:redo', 'act:save', 'act:file', 'act:present', 'act:alt', ...workspaces.map(([, m]) => `tab:${m}`), ...designViews.map(([, v]) => `view:${v}`)];
check('every command-search id from before is still listed', before.every((i) => ids.includes(i) && action(i).where.includes('palette')), before.filter((i) => !ids.includes(i)).join(', '));
check('command search names follow the shell; old names stay searchable', action('act:present').label === 'Present to the client' && action('tab:quote').label === 'Go to Estimate' && /quote/.test(action('tab:quote').keywords ?? '') && action('view:plan').label === 'Show Plan');
check('every screen in command search (14 + Settings) and 6 views', workspaces.length === 15 && designViews.length === 6);
check('an action with a key shows it in its tooltip', actions.filter((a) => a.keyLabel).every((a) => tooltip(a).includes(`(${a.keyLabel})`)));
check('tooltip form: label (key) · hint', tooltip(action('act:undo')) === 'Undo (⌘Z)' && tooltip(action('act:present')).startsWith('Present to the client · '));
// No two actions answer the same key
const key0 = (k: string, shift = false) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: shift, altKey: false });
const keyIds = actions.flatMap((a) => (a.keys ?? []).map((k) => `${k.key}|${k.mod}|${k.shift}`));
check('no key is listed twice', new Set(keyIds).size === keyIds.length);

// ── W7: one form for names, keys, tooltips and terms ─────────────────────────
check('labels start with a capital and have no full stop; hints are one sentence ending in one', actions.every((a) => /^[A-Z0-9]/.test(a.label) && !/\.$/.test(a.label) && (!a.hint || (/^[A-Z]/.test(a.hint) && /\.$/.test(a.hint)))),
  actions.filter((a) => !/^[A-Z0-9]/.test(a.label) || /\.$/.test(a.label) || (a.hint && !/\.$/.test(a.hint))).map((a) => a.id).join(', '));
check('an action has keys exactly when it shows a key, and only where keys run', actions.every((a) => !!a.keys === !!a.keyLabel && (!a.keys || a.where.includes('shortcut'))));
check('keys are spelled out off a Mac (Ctrl+, Shift+, Delete)', keyText('⇧⌘Z', false) === 'Shift+Ctrl+Z' && keyText('⌫', false) === 'Delete' && keyText('⌘K', true) === '⌘K' && keyText('⇧click', false) === 'Shift+click');
const sheetRows = shortcutSheet().flatMap((g) => g.rows);
check('the shortcut sheet lists every key in the action list', actions.filter((a) => a.keyLabel && a.where.includes('shortcut')).every((a) => sheetRows.some((r) => r.label === a.label && r.key === keyText(a.keyLabel!))), String(sheetRows.length));
check('? opens the shortcut sheet; not while typing', actionForKey(key0('?', true), false)?.id === 'act:keys' && actionForKey(key0('?', true), true) === null);
{
  // Screens are named as the shell names them: no "Quote tab", "Rendering tab", "Orders tab" or "Sheet cutlist" in what people read
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mjs)$/.test(f) ? [p] : []; });
  const stale = /\b(Quote|Orders|Rendering|Business|Money|Clients|Drawings|Design|Room|Cabinets?|Selections) tab\b|[Ss]heet cutlist\b/;
  const hits = walk('src').flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const))
    .filter(([f, , l]) => !/^\s*(\/\/|\*|\/\*)/.test(l) && !(f.endsWith('ui/actions.ts') && /export const workspaces/.test(l)) && stale.test(l.replace(/\(was [^)]*\)/g, '')));
  check('old screen names are gone from what people read', hits.length === 0, hits.slice(0, 3).map(([f, n]) => `${f}:${n}`).join(', '));
  const { strayGlyphs } = await import('../src/ui/icons');
  const strays = walk('src/ui').filter((f) => f.endsWith('.tsx') && strayGlyphs.test(readFileSync(f, 'utf8')));
  check('icons come from one set (no look-alike close or refresh glyphs)', strays.length === 0, strays.join(', '));
}

// ── Keys behave as before W0 ─────────────────────────────────────────────────
const key = (k: string, o: Partial<{ meta: boolean; ctrl: boolean; shift: boolean; alt: boolean }> = {}) => ({ key: k, metaKey: !!o.meta, ctrlKey: !!o.ctrl, shiftKey: !!o.shift, altKey: !!o.alt });
check('⌘Z and Ctrl+Z undo', actionForKey(key('z', { meta: true }), false)?.id === 'act:undo' && actionForKey(key('z', { ctrl: true }), false)?.id === 'act:undo');
check('⇧⌘Z redoes (the key arrives as "Z")', actionForKey(key('Z', { meta: true, shift: true }), false)?.id === 'act:redo');
check('undo keys are left to a field being typed in', actionForKey(key('z', { meta: true }), true) === null);
check('⌘K works even while typing', actionForKey(key('k', { meta: true }), true)?.id === 'act:search');
check('a plain K does nothing', actionForKey(key('k'), false) === null);
useStore.setState({ mode: 'design' } as never);
check('in Design, Z frames and ⇧Z resets the view', actionForKey(key('z'), false)?.id === 'cam:frame' && actionForKey(key('Z', { shift: true }), false)?.id === 'cam:reset');
check('1–6 pick the views', ['3d', 'plan', 'elev-back', 'elev-left', 'elev-right', 'elev-front'].every((v, i) => actionForKey(key(String(i + 1)), false)?.id === `view:${v}`));
check('A opens the Add palette', actionForKey(key('a'), false)?.id === 'add:palette');
check('single keys never fire while typing', ['a', 'z', '1', 'Z'].every((k) => actionForKey(key(k, { shift: k === 'Z' }), true) === null));
check('single keys never fire with ⌘, Ctrl or ⌥ held', actionForKey(key('a', { meta: true }), false) === null && actionForKey(key('a', { ctrl: true }), false) === null && actionForKey(key('a', { alt: true }), false) === null && actionForKey(key('1', { alt: true }), false) === null);
useStore.setState({ mode: 'quote' } as never);
useStore.setState({ mode: 'design' } as never);
check('[ ] and F are the panel and focus keys in Design', actionForKey(key('['), false)?.id === 'panel:left' && actionForKey(key(']'), false)?.id === 'panel:right' && actionForKey(key('f'), false)?.id === 'view:focus');
check('F typed in a field is just an F', actionForKey(key('f'), true) === null && actionForKey(key('['), true) === null);
usePrefs.getState().resetPrefs();
action('view:focus').run({ openDialog: () => undefined, toggleSearch: () => undefined });
check('F turns focus mode on', usePrefs.getState().focus === true);
useStore.setState({ selectedId: null, group: [], editing: null } as never);
check('Esc with nothing picked leaves focus mode', actionForKey(key('Escape'), false)?.id === 'sel:clear' && (actionForKey(key('Escape'), false)!.run({ openDialog: () => undefined, toggleSearch: () => undefined }), usePrefs.getState().focus === false));
usePrefs.getState().resetPrefs();
check('Esc with nothing picked and no focus mode does nothing', actionForKey(key('Escape'), false) === null);
useStore.setState({ mode: 'quote' } as never);
check('outside Design, A and Z do nothing', actionForKey(key('a'), false) === null && actionForKey(key('z'), false) === null);
useStore.setState({ mode: 'design' } as never);
check('keyMatches: "any" ignores modifiers', keyMatches({ key: 'delete', mod: 'any' }, key('Delete', { meta: true })));

const s = useStore.getState();
const cabs = s.project.cabinets;
const ctxNone = { openDialog: () => undefined, toggleSearch: () => undefined };
const reset = () => useStore.setState({ mode: 'design', selectedId: null, editing: null, group: [] } as never);
reset();
check('nothing picked: Delete, ⌘D and Escape do nothing', [key('Delete'), key('d', { meta: true }), key('Escape')].every((k) => actionForKey(k, false) === null));
useStore.getState().select(cabs[0].id);
check('one cabinet in Design: Delete, Backspace, ⌘D and Escape apply', actionForKey(key('Delete'), false)?.id === 'sel:delete' && actionForKey(key('Backspace'), false)?.id === 'sel:delete' && actionForKey(key('d', { meta: true }), false)?.id === 'sel:duplicate' && actionForKey(key('Escape'), false)?.id === 'sel:clear');
check('Escape keeps its default; Delete does not', action('sel:clear').keepDefault === true && !action('sel:delete').keepDefault);
check('keys are left to fields', actionForKey(key('Backspace'), true) === null);
useStore.setState({ mode: 'quote' } as never);
check('in another workspace the selection keys do nothing', actionForKey(key('Delete'), false) === null && actionForKey(key('Escape'), false) === null);
// W4: double-click shows the cabinet in the docked inspector, no window in the way: it is simply picked
useStore.setState({ mode: 'design', selectedId: null, reveal: null } as never);
useStore.getState().edit({ kind: 'cabinet', id: cabs[0].id });
{ const s = useStore.getState(); check('edit(cabinet) picks it, opens no editor and reveals Size & placement', s.selectedId === cabs[0].id && s.editing === null && s.reveal?.section === 'size' && s.reveal.n === 1); }
check('…and the selection keys apply to it as to any pick', actionForKey(key('Delete'), false)?.id === 'sel:delete' && actionForKey(key('Escape'), false)?.id === 'sel:clear');
useStore.getState().edit({ kind: 'cabinet', id: cabs[0].id, tab: 'top' });
check('edit with a tab reveals that section, and asking again counts again', useStore.getState().reveal?.section === 'top' && useStore.getState().reveal?.n === 2);
useStore.getState().edit({ kind: 'ceiling' });
{ const s = useStore.getState(); check('edit(ceiling) shows the room element and lets go of the cabinet', s.editing?.kind === 'ceiling' && s.selectedId === null && s.reveal?.section === 'ceiling'); }
check('Esc puts a room element away (Delete does nothing to it)', actionForKey(key('Escape'), false)?.id === 'sel:clear' && actionForKey(key('Delete'), false) === null);
action('sel:clear').run(ctxNone);
check('…back to the room', useStore.getState().editing === null && useStore.getState().selectedId === null);
useStore.getState().edit({ kind: 'ladder' }); useStore.getState().select(cabs[1].id);
check('picking a cabinet puts a room element away', useStore.getState().editing === null && useStore.getState().selectedId === cabs[1].id);
useStore.setState({ present: true, selectedId: null } as never); useStore.getState().edit({ kind: 'cabinet', id: cabs[0].id });
check('while presenting, nothing opens for editing', useStore.getState().selectedId === null && useStore.getState().editing === null);
useStore.setState({ present: false, selectedId: cabs[0].id, editing: null } as never);
useStore.setState({ group: [cabs[0].id, cabs[1].id] } as never);
const many = actionForKey(key('Delete'), false) === null && actionForKey(key('d', { meta: true }), false) === null;
check('a picked group: Delete and ⌘D do nothing, Escape lets go', many && actionForKey(key('Escape'), false)?.id === 'sel:clear');
// Running the actions: the same store calls as before
reset(); useStore.getState().select(cabs[0].id);
const n = useStore.getState().project.cabinets.length;
const ctx = { openDialog: () => undefined, toggleSearch: () => undefined };
action('sel:duplicate').run(ctx);
check('⌘D duplicates the picked cabinet', useStore.getState().project.cabinets.length === n + 1);
action('act:undo').run(ctx);
check('undo takes it back', useStore.getState().project.cabinets.length === n);
let opened = '';
action('act:new').run({ openDialog: (k) => { opened = k; }, toggleSearch: () => undefined });
check('New opens the new-job dialog through the shell', opened === 'new');

// ── W5: the project outline (pure) and its preferences ─────────────────────────
{
  const { buildOutline, outlineFromRooms, roomContents, flatten, searchOutline, pathTo } = await import('../src/model/outline');
  const { sampleProject } = await import('../src/model/defaults');
  const sp = sampleProject();
  const tree = buildOutline(sp);
  const all = flatten(tree);
  const keyOk = (s: string) => /^[a-z0-9:_-]{1,40}$/i.test(s);
  check('every outline key is a valid, unique preference key', all.every((r) => keyOk(r.node.key)) && new Set(all.map((r) => r.node.key)).size === all.length);
  const cabRows = all.filter((r) => r.node.kind === 'cabinet');
  check('every cabinet is in the outline exactly once', cabRows.length === sp.cabinets.length && sp.cabinets.every((c) => cabRows.some((r) => r.node.ref && 'id' in r.node.ref && r.node.ref.id === c.id)));
  const back = all.find((r) => r.node.key === 'w:back')!.node.children ?? [];
  const offs = back.map((n) => [...sp.cabinets, ...(sp.panels ?? []), ...(sp.openings ?? [])].find((x) => n.ref && 'id' in n.ref && x.id === n.ref.id)!.offset);
  check('items on a wall are in order along it', offs.every((o, i) => i === 0 || o >= offs[i - 1]), offs.join(' '));
  check('one room, one floor: the room is at the top (no empty levels)', tree.length === 1 && tree[0].kind === 'room');
  check('room components are listed', all.some((r) => r.node.key === 'e:ceiling') && all.some((r) => r.node.key === 'e:lights') && all.some((r) => r.node.key === 'e:details'));
  const first = sp.cabinets[0];
  const at = pathTo(tree, (r) => r.kind === 'cabinet' && r.id === first.id);
  check('pathTo finds a cabinet and the rows above it (room, wall)', !!at && at.path.length === 2 && at.path[1] === `w:${first.wall}`, JSON.stringify(at));
  const hits = searchOutline(tree, first.name.toLowerCase());
  check('search keeps the match and the rows above it', !!at && hits.has(at.key) && at.path.every((x) => hits.has(x)));
  check('search needs every word', searchOutline(tree, `${first.name} zzzz`).size === 0 && searchOutline(tree, '  ').size === 0);
  // Fictional multi-property, multi-floor job with a scan (the levels W5 prepares for)
  const rooms = [
    // IDs in the mobile exchange's form (opaque tokens); names only label the groups
    { id: 'k', name: 'Kitchen', active: true, cabinets: 3, property: { id: 'prop-A', name: 'Main house' }, floor: { id: 'fl-1', name: 'Ground floor' }, scans: [{ id: 'scan1', name: 'Kitchen scan' }] },
    { id: 'm', name: 'Mudroom', active: false, cabinets: 2, property: { id: 'prop-A', name: 'Main house' }, floor: { id: 'fl-1', name: 'Ground floor' } },
    { id: 'b', name: 'Bath', active: false, cabinets: 1, property: { id: 'prop-A', name: 'Main house' }, floor: { id: 'fl-2', name: 'Upstairs' } },
    { id: 'g', name: 'Garage shop', active: false, cabinets: 4, property: { id: 'prop-B', name: 'Guest cottage' }, floor: { id: 'fl-3', name: 'Ground floor' } },
  ];
  const multi = outlineFromRooms(rooms, (r) => roomContents(sp, r.scans));
  const mf = flatten(multi);
  check('two properties: grouped by property, then floor where floors differ', multi.length === 2 && multi.every((n) => n.kind === 'property') && multi[0].children!.every((n) => n.kind === 'floor') && multi[1].children!.every((n) => n.kind === 'room'), multi.map((n) => `${n.label}[${n.children!.map((c) => c.kind).join(',')}]`).join(' '));
  check('grouping keys are valid and unique', mf.every((r) => keyOk(r.node.key)) && new Set(mf.map((r) => r.node.key)).size === mf.length);
  // W8: identity, not names. Two floors named alike stay apart; a rename moves nothing; long or unusual IDs never collide
  {
    const { k } = await import('../src/model/outline');
    const sameName = outlineFromRooms([
      { id: 'r1', name: 'Kitchen', active: true, cabinets: 1, floor: { id: 'f-a', name: 'Main floor' } },
      { id: 'r2', name: 'Den', active: false, cabinets: 1, floor: { id: 'f-b', name: 'Main floor' } },
    ], () => []);
    check('two floors with the same name are two groups (grouped by ID)', sameName.length === 2 && sameName.every((n) => n.kind === 'floor' && n.label === 'Main floor') && sameName[0].key !== sameName[1].key);
    const renamed = outlineFromRooms(rooms.map((r) => ({ ...r, property: r.property && { ...r.property, name: r.property.name + ' (renamed)' } })), (r) => roomContents(sp, r.scans));
    check('renaming a property changes its label, not its rows’ keys (open/shut state kept)', eq(flatten(renamed).map((r) => r.node.key), mf.map((r) => r.node.key)) && renamed[0].label === 'Main house (renamed)');
    const uuidA = '7f3c2a10-1b2c-4d5e-8f90-a1b2c3d4e5f6-0001-aaaa', uuidB = '7f3c2a10-1b2c-4d5e-8f90-a1b2c3d4e5f6-0001-bbbb';
    const trial = ['c:Base 1', 'c:base-1', 'c:BASE_1', 'c:base 1', `c:${uuidA}`, `c:${uuidB}`, 'c:a/b', 'c:a-b', 'c:a b', 'c:é', 'c:e'];
    const keys = trial.map(k);
    check('row keys never collide: ids that read alike once cleaned up, or share a long prefix, get different keys', new Set(keys).size === trial.length && keys.every(keyOk), keys.join(' '));
    check('an id that already fits is its own key (stored open/shut state carries over)', k('c:b2') === 'c:b2' && k('w:back') === 'w:back' && k('r:room-1') === 'r:room-1');
    check('keys are stable (the same id gives the same key every time)', eq(trial.map(k), keys));
  }
  // W8: the cut-sheet and footprint caches give exactly what the uncached code gives, and a changed job is re-packed
  {
    const { optimize, optimizeUncached } = await import('../src/model/optimizer');
    const { cutStock, defaultCutlist, optimizerParts } = await import('../src/model/cutlist');
    const { findIssues } = await import('../src/model/layout');
    const data = defaultCutlist(sp);
    const parts = optimizerParts(sp, data), stock = cutStock(sp, data);
    const a = optimize(parts, stock, data.options), b = optimize(parts, stock, data.options), u = optimizeUncached(parts, stock, data.options);
    check('cached sheet layouts match the uncached optimizer exactly', JSON.stringify(a) === JSON.stringify(u) && JSON.stringify(b) === JSON.stringify(u));
    const wider = { ...sp, cabinets: sp.cabinets.map((c, i) => (i === 0 ? { ...c, width: c.width + 6 } : c)) };
    const wp = optimizerParts(wider, data);
    check('a changed job is packed again, not served from the cache', JSON.stringify(optimize(wp, cutStock(wider, data), data.options)) === JSON.stringify(optimizeUncached(wp, cutStock(wider, data), data.options)) && JSON.stringify(optimize(wp, cutStock(wider, data), data.options)) !== JSON.stringify(a));
    let threw = false; try { (a[0].sheets as unknown[]).push(1); } catch { threw = true; }
    check('cached layouts are read-only (a caller cannot change what the next caller gets)', threw);
    check('layout issues are the same on a repeat call (footprints reused)', JSON.stringify(findIssues(sp.room, sp.cabinets, sp.settings)) === JSON.stringify(findIssues(sp.room, sp.cabinets, sp.settings)));
  }
  check('inactive rooms are one row each (a large job stays short)', mf.filter((r) => r.node.kind === 'room' && !(r.node.ref as { active: boolean }).active).every((r) => !r.node.children));
  check('reference scans show under their room, marked reference only', mf.some((r) => r.node.kind === 'scan' && r.path.includes('scans')) && mf.find((r) => r.node.key === 'scans')!.node.detail!.includes('reference only'));
  check('no scans: no scans group', !all.some((r) => r.node.kind === 'scans'));
  // Large job: building and searching stays fast
  const big = { ...sp, cabinets: Array.from({ length: 600 }, (_, i) => ({ ...sp.cabinets[i % sp.cabinets.length], id: `big${i}`, name: `B${i}`, offset: i * 10 })) };
  const t0 = performance.now(); let n = 0; for (let i = 0; i < 20; i++) n += flatten(buildOutline(big)).length + searchOutline(buildOutline(big), 'b59').size; const ms = (performance.now() - t0) / 20;
  check('600 cabinets: outline built and searched in under 25 ms', ms < 25 && n > 0, `${ms.toFixed(2)} ms`);
  const pr = parsePrefs(JSON.stringify({ leftTab: 'library', outline: { 'w:back': false, 'r:k': true, 'bad key!': true, x: 'y' }, libWall: 'left' }));
  check('W5 prefs: tab, open rows and Adds-to wall are kept', pr.leftTab === 'library' && eq(pr.outline, { 'w:back': false, 'r:k': true }) && pr.libWall === 'left', JSON.stringify([pr.leftTab, pr.outline, pr.libWall]));
  const bad = parsePrefs(JSON.stringify({ leftTab: 'cabinets', outline: [1], libWall: 'ceiling' }));
  check('W5 prefs: unknown values fall back (Outline tab, automatic wall)', bad.leftTab === 'outline' && eq(bad.outline, {}) && bad.libWall === 'auto');
  check('context menu actions come from the registry', actions.filter((a) => a.where.includes('context')).length >= 8);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
