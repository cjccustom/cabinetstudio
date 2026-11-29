"""Independent check of cabinetry panel, face frame, front, drawer-box and shelf sizes in the benchmark exports.

Works from each benchmark's inputs alone (the shop standards table in inputs.md, the cabinets and rows in
project.json; no application code) with the rules written out below, and compares with outputs/components.csv.
Covers base, wall and tall cabinets without scribes, blind corners, islands, mantels or applied panels; anything
else is reported as not covered. Usage: python3 -I verify-cabinetry.py review-build/benchmarks

Rules (the shop's construction standards as configured, Eagle's ordering rules for fronts and boxes):
  Frameless is worked as a face frame of the case edges: stiles and rails are the actual ply thickness, no
    face frame depth, no bottom reveal, fronts full overlay (actual thickness - half the door gap).
  Box: sides H (base and tall less nothing: the toe notch is cut out of them) x (D - face frame thickness);
    bottom, top, stretchers and back cut width = W - 2 * overhang - 2 * nominal thickness + 2 * dado depth;
    bottom and top depth = side depth - back rabbet; stretchers the stretcher width.
  Bottom: top face at (toe kick + bottom rail - bottom reveal) on base and tall, (bottom rail - reveal) on wall;
    the back runs from under the bottom (that less the actual thickness) to the top; with no bottom, from 0.
  Face frame: stiles H - toe kick (base, tall) or H (wall); rails between the stiles (W - 2 * stile).
    Openings: the face frame height less the top rail, the bottom rail (none with no bottom), and a mid rail
    between rows; rows with a set height keep it, the rest share what's left equally.
  Fronts: inset = opening - 2 * inset reveal each way; a pair floor16((opening - 3 * reveal) / 2).
    Overlay = opening + overlay at the case edges; at a mid rail, (mid rail - door gap) / 2 each; a pair
    splits the width less one door gap.
  Drawer boxes (Eagle): floor16(opening W - width deduction for the slide and side), floor16(opening H - height
    deduction), the longest slide length that fits (D - face frame - back rabbet - rear clearance).
    Tandem: 5/8" (1/2" sides) or 3/8" (5/8" sides) off the width, 13/16" off the height; lengths 9-21 in 3" steps.
  Adjustable shelves: between the sides less the shelf clearance; side depth - back rabbet - shelf setback.
  Countertops (stone): depth = cabinet depth + the fronts' projection (a door thickness on overlay, none on inset,
    which is flush with the face frame) + the overhang (6.2, CS-616).
"""
import csv, json, math, re, sys, pathlib
from collections import Counter

root = pathlib.Path(sys.argv[1]); fails = 0; covered = 0; skipped = []
f16 = lambda v: math.floor(v * 16 + 1e-6) / 16
k = lambda *v: tuple(round(x, 3) for x in v)
TANDEM = {'w': {0.5: 0.625, 0.625: 0.375}, 'h': 0.8125, 'len': [9, 12, 15, 18, 21]}
SIDEMOUNT = {'w': {0.5: 1.0625, 0.625: 1.0625}, 'h': 0.5, 'len': [10, 12, 14, 16, 18, 20, 22, 24]}

def settings(d):
    t = (d / 'inputs.md').read_text()
    s = {}
    for name, v in re.findall(r'^\| (\w+) \| ([^|]+) \|', t, re.M):
        v = v.strip()
        try: s[name] = float(v)
        except ValueError: s[name] = {'true': True, 'false': False}.get(v, v)
    s.setdefault('construction', 'faceframe')
    if s['construction'] == 'frameless':
        ta = s['boxActualThickness']
        s.update(ffThickness=0, ffOverhang=0, stileWidth=ta, topRailWidth=ta, bottomRailWidth=ta, midRailWidth=ta, bottomReveal=0, doorMount='overlay', doorOverlay=ta - s['doorGap'] / 2)
    return s

def expect(c, s):
    W, H, D = c['width'], c['height'], c['depth']; kind = c['kind']
    tn, ta, dd = s['boxThickness'], s['boxActualThickness'], s['dadoDepth']
    rw = max(s['backRabbetWidth'], s['backThickness']); kick = s['toeKickHeight'] if kind in ('base', 'tall') else 0
    boxD = D - s['ffThickness']; cutW = W - 2 * s['ffOverhang'] - 2 * tn + 2 * dd; inner = cutW - 2 * dd
    noBottom = kind != 'base' and c.get('noBottom')
    bottomRail = 0 if noBottom else s['bottomRailWidth']
    out = Counter()
    out[('Side',) + k(H, boxD, tn)] += 2
    if not noBottom: out[('Bottom',) + k(cutW, boxD - rw, tn)] += 1
    if kind != 'base': out[('Top',) + k(cutW, boxD - rw, tn)] += 1
    botTop = kick + s['bottomRailWidth'] - s['bottomReveal']
    out[('Back',) + k(H - (0 if noBottom else botTop - ta), cutW, s['backThickness'])] += 1
    if s['construction'] != 'frameless':
        out[('Stile',) + k(H - kick, s['stileWidth'], s['ffThickness'])] += 2
        out[('Top rail',) + k(W - 2 * s['stileWidth'], s['topRailWidth'], s['ffThickness'])] += 1
        if not noBottom: out[('Bottom rail',) + k(W - 2 * s['stileWidth'], s['bottomRailWidth'], s['ffThickness'])] += 1
    rows = c['rows']; n = len(rows)
    openings = (H - kick) - s['topRailWidth'] - bottomRail - (n - 1) * s['midRailWidth']
    fixed = sum(r['height'] for r in rows if r['height'] is not None); free = sum(1 for r in rows if r['height'] is None)
    hs = [r['height'] if r['height'] is not None else (openings - fixed) / free for r in rows]
    ow = W - 2 * s['stileWidth']; inset = s['doorMount'] == 'inset'
    slide = TANDEM if s['drawerSlide'] == 'tandem' else SIDEMOUNT
    depth = boxD - rw - s['drawerRearClearance']; L = max([x for x in slide['len'] if x <= depth + 1e-9] or [0])
    for i, r in enumerate(rows):
        oh = hs[i]
        top = s['doorOverlay'] if i == 0 else (s['midRailWidth'] - s['doorGap']) / 2
        bot = s['doorOverlay'] if i == n - 1 else (s['midRailWidth'] - s['doorGap']) / 2
        if inset: fh, fw1 = oh - 2 * s['insetReveal'], ow - 2 * s['insetReveal']; fw2 = f16((ow - 3 * s['insetReveal']) / 2)
        else: fh, fw1 = oh + top + bot, ow + 2 * s['doorOverlay']; fw2 = (ow + 2 * s['doorOverlay'] - s['doorGap']) / 2
        if r['type'] == 'drawer':
            out[('Drawer front',) + k(fh, fw1, s['doorThickness'])] += 1
            out[('Drawer box',) + k(L, f16(ow - slide['w'][s['drawerSide']]), f16(oh - slide['h']))] += 1
        elif r['type'] == 'doors':
            if r['doors'] == 2: out[('Door',) + k(fh, fw2, s['doorThickness'])] += 2
            else: out[('Door',) + k(fh, fw1, s['doorThickness'])] += 1
        if r['type'] in ('doors', 'open') and r.get('shelves'):
            out[('Adjustable shelf',) + k(inner - s['shelfClearance'], boxD - rw - s['shelfSetback'], tn)] += r['shelves']
    if kind == 'base' and c.get('countertop') and (c.get('topKind') or 'stone') not in ('wood', 'paint'):
        # The countertop's depth: from the face of the fronts (overlay: a door's thickness in front of the case; inset: the face frame), plus the overhang
        out[('Countertop depth',) + k(D + (0 if inset else s['doorThickness']) + s['counterOverhang'])] += 1
    return out

for d in sorted(root.glob('[0-9]*')):
    if not (d / 'outputs/components.csv').exists(): continue
    p = json.loads((d / 'project.json').read_text()); s = settings(d)
    rooms = [(p.get('roomName', 'Room'), p)] + [(r['name'], r) for r in p.get('rooms', []) if r['id'] != p.get('roomId')]
    rows = list(csv.DictReader((d / 'outputs/components.csv').open()))
    for room, r in rooms:
        for c in r['cabinets']:
            if c['kind'] not in ('base', 'wall', 'tall') or c.get('mantel') or c.get('island') or c.get('blind') or c.get('corner') or c.get('scribeLeft') or c.get('scribeRight') or any(x['type'] == 'falseFront' for x in c['rows']):
                skipped.append(f"{d.name} {room} {c['name']}"); continue
            want = expect(c, s)
            names = {x[0] for x in want}
            got = Counter()
            for x in rows:
                if x['Room'] == room and x['Cabinet'] == c['name']:
                    nm = 'Side' if x['Part'].startswith('Side') else x['Part']
                    if nm in names: got[(nm,) + k(float(x['Length']), float(x['Width']), float(x['Thickness']))] += 1
                    if x['Role'] == 'counter' and 'Countertop depth' in names: got[('Countertop depth',) + k(float(x['Width']))] += 1
            covered += 1
            for part in sorted(names):
                w = {x: q for x, q in want.items() if x[0] == part}; g = {x: q for x, q in got.items() if x[0] == part}
                if part == 'Countertop depth' and not g: continue  # joined into the run's lead cabinet's top (checked there)
                ok = w == g; fails += not ok
                if not ok: print(f"{d.name} | {room} {c['name']} ({c['kind']} {c['width']}×{c['height']}×{c['depth']}) | {part}: expected {sorted(w.items())} | exported {sorted(g.items())} | FAIL")
print(f'cabinets checked: {covered}; not covered: {len(skipped)} ({", ".join(skipped)})')
print('failures', fails)
sys.exit(1 if fails else 0)
