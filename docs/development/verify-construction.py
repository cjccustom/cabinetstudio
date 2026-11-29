"""Independent check of furniture construction components (CS-603, CS-604) in the benchmark exports.

Recomputes the key manufacturing components of each bed and case piece from its inputs in project.json
alone (no application code), using the construction rules written out below, and compares them with
outputs/furniture-components.csv (component, hand, quantity and finished L × W × T, to 1/1000").

Rules (shop rules of thumb, as stated in the 6.1c change report):
  case: 3/4" sides, case width = width - 2 * overhang, case depth = depth - overhang, 3/4" front set back;
        dovetailed case (solid default): sub-top full width, bottom between the sides + 2 * 3/8" sliding dovetail;
        dados and rabbets: both + 2 * 1/4"; solid case: 1/2" shiplapped back (laps 3/8", gaps 1/16", boards about
        5-1/2"), web frames of 2-1/2" rails (front and back the frame length, sides depth - 5 + 2 * 1" tenons);
        drawer boxes from the clear opening by the slide's deductions (Tandem 563H 5/8 W with 1/2" sides, 13/32 with 5/8";
        563F 7/16 with 3/4"; 13/16 H; side mount 1-1/16 W, 1/2 H), floored to 1/16, the longest slide size within the
        clear depth less 1/2;
        plinth set back 1": front 2 * (case width/2 - 1), returns to the back, a back rail between the returns;
        five-piece doors: 2-1/4" stiles and rails, 3/8" stub tenons and panel grooves, plywood panels 1/16" small.
  bed (frame): 3" posts, 1-1/2 × 7 rails, 1 × 1-1/2 ledgers the rail length, slats the width less the rails and
        1/4", one every 6" along the rails; a center rail and two legs over a 50" opening (legs deck - 3/4 - 3-1/2).
Usage: python3 -I verify-construction.py review-build/benchmarks
"""
import csv, json, math, re, sys, pathlib

root = pathlib.Path(sys.argv[1]); fails = 0
key = lambda l, w, t: (round(l, 3), round(w, 3), round(t, 3))

def check(bench, piece, want):
    global fails
    rows = [x for x in csv.DictReader((root / bench / 'outputs/furniture-components.csv').open()) if x['Piece'] == piece]
    for name, hand, qty, l, w, t in want:
        got = sum(int(x['Qty']) for x in rows if x['Component'] == name and (x.get('Hand') or '') == hand and key(float(x['Finished L']), float(x['Finished W']), float(x['Finished T'])) == key(l, w, t))
        ok = got == qty; fails += not ok
        print(f"{bench} | {piece} | {name}{' (' + hand + ')' if hand else ''} {qty} × {l:.4g} × {w:.4g} × {t:.4g}: exported {got} | {'PASS' if ok else 'FAIL'}")

for d in sorted(root.glob('[0-9]*')):
    p = json.loads((d / 'project.json').read_text())
    STD = dict((m.group(1), m.group(2).strip()) for m in re.finditer(r'^\| (\w+) \| ([^|]+) \|', (d / 'inputs.md').read_text(), re.M))
    for c in p.get('cases') or []:
        cw = c['width'] - 2 * c['overhang']; cd = c['depth'] - c['overhang']; H = c['height'] - c['topT'] - c['baseH']
        inner = cw - 1.5; solid = c['grade'] == 'solid'; how = c.get('caseJoinery') or ('dovetail' if solid else 'dado-rabbet')
        backT = 0.5 if solid else 0.25; depth_in = cd - 0.75 - backT
        want = [('Case side', 'left', 1, H, cd - 0.75, 0.75), ('Case side', 'right', 1, H, cd - 0.75, 0.75)]
        if how == 'dovetail': want += [('Sub-top', '', 1, cw, depth_in, 0.75), ('Case bottom', '', 1, inner + 0.75, depth_in, 0.75)]
        elif how == 'dado-rabbet': want += [('Sub-top', '', 1, inner + 0.5, depth_in, 0.75), ('Case bottom', '', 1, inner + 0.5, depth_in, 0.75)]
        rows = c['rows']; fixed = sum(r['h'] for r in rows if r['h'] is not None); free = sum(1 for r in rows if r['h'] is None)
        each = (H - fixed) / free if free else 0; hs = [r['h'] if r['h'] is not None else each for r in rows]
        if solid:
            wb = inner + 1; n = max(2, math.ceil(wb / 5.5)); bw = (wb + (n - 1) * (0.375 - 1 / 16)) / n
            want += [('Back board, end', 'left', 1, H, bw, 0.5), ('Back board, end', 'right', 1, H, bw, 0.5), ('Back board, middle', '', n - 2, H, bw, 0.5)]
            want += [('Web frame side rail', '', 2 * (len(rows) - 1), depth_in - 5 + 2, 2.5, 0.75)]
        else: want += [('Back', '', 1, H, inner + 0.75, 0.25)]
        if c['base'] == 'plinth':
            px = cw / 2 - 1; faceZ = c['depth'] / 2 - c['overhang']; back = faceZ - cd; pz1 = faceZ - 1 - 0.75
            want += [('Plinth front', '', 1, 2 * px, c['baseH'], 0.75), ('Plinth return', 'left', 1, pz1 - back, c['baseH'], 0.75), ('Plinth return', 'right', 1, pz1 - back, c['baseH'], 0.75), ('Plinth back rail', '', 1, 2 * px - 1.5, c['baseH'], 0.75)]
        # Drawer boxes (Eagle dovetail, the default), per drawer from the clear opening, for the slide (6.2, CS-612):
        # side mount (overlay default): 1-1/16 off the width, 1/2 off the height; Tandem (inset default): 5/8 (1/2" sides)
        # or 3/8 (5/8" sides) off the width, 13/16 off the height; floored to 1/16; length the longest of the slide's sizes
        # within the clear depth (case depth - 3/4 front - back) less 1/2 rear clearance
        # 6.3: the shop standard (inputs.md furnitureSlide / furnitureDrawerSide, Tandem and 1/2" unless set), Tandem's
        # version by side: 563H (Blum: 5/8 off with 1/2" sides, 13/32 with 5/8"), 563F (3/4" sides, 7/16)
        tandem = (c.get('slide') or STD.get('furnitureSlide', 'tandem')) == 'tandem'
        sd = c.get('drawerSide') or float(STD.get('furnitureDrawerSide', 0.5))
        wded = ({0.5: 0.625, 0.625: 0.40625, 0.75: 0.4375}[sd]) if tandem else 1.0625; hded = 0.8125 if tandem else 0.5
        lens = [9, 12, 15, 18, 21] if tandem else [10, 12, 14, 16, 18, 20, 22, 24]
        slide = max([x for x in lens if x <= depth_in - 0.5] or [0])
        f16 = lambda v: math.floor(v * 16 + 1e-6) / 16
        if (c.get('drawerJoinery') or 'dovetail') == 'dovetail':
            boxes = {}
            top = H
            for i, r in enumerate(rows):
                h = hs[i]; above = 0.75 if i == 0 else 0.375; below = 0.75 if i == len(rows) - 1 else 0.375
                for k in range(r['split']):
                    left = 0.75 if k == 0 else 0.375; right = 0.75 if k == r['split'] - 1 else 0.375
                    if r['type'] == 'drawer':
                        kk = key(f16(cw / r['split'] - left - right - wded), f16(h - above - below - hded), slide); boxes[kk] = boxes.get(kk, 0) + 1
            for (l, w, t), q in boxes.items(): want.append(('Drawer box (Eagle dovetail, purchased)', '', q, l, w, t))
        if c.get('frontStyle') == 'shaker':
            for i, r in enumerate(rows):
                if r['type'] != 'doors': continue
                fw, fh = cw / r['split'] - 0.125, hs[i] - 0.125
                if fw <= 24: want += [('Door rail', '', 2 * r['split'], fw - 4.5 + 0.75, 2.25, 0.75), ('Door panel', '', r['split'], fh - 4.5 + 0.75 - 1 / 16, fw - 4.5 + 0.75 - 1 / 16, 0.25)]
        # Several rows of identical parts can be listed as more than one mark (different machining): sum them per size
        merged = {}
        for name, hand, q, l, w, t in want: merged[(name, hand, key(l, w, t))] = merged.get((name, hand, key(l, w, t)), 0) + q
        check(d.name, c['name'], [(n, h, q, *k) for (n, h, k), q in merged.items()])
    for b in p.get('beds') or []:
        if b['style'] != 'frame': print(d.name, b['name'], 'not a frame bed: not covered'); continue
        m = {'twin': (38, 75), 'twinxl': (38, 80), 'full': (54, 75), 'queen': (60, 80), 'king': (76, 80), 'calking': (72, 84)}[b['mattress']]
        iw, il = m[0] + 1, m[1] + 1; W = iw + 6; on_bed = b['headboard'] != 'none' and b.get('headMount', 'bed') == 'bed'; L = il + 3 + (0 if on_bed else 3)
        side = L - 6
        want = [('Slat ledger', '', 2, side, 1.5, 1), ('Slat', '', math.ceil(side / 6), W - 3 - 0.25, 3.5, 0.75)]
        if iw > 50: want += [('Center rail', '', 1, side, 3.5, 1.5), ('Center support leg', '', 2, b['deckH'] - 0.75 - 3.5, 2.5, 2.5)]
        if on_bed: want += [('Headboard post', 'left', 1, b['headH'], 3, 3), ('Headboard post', 'right', 1, b['headH'], 3, 3)]
        check(d.name, b['name'], want)
        bearing = (W - 3 - 0.25) / 2 - (W / 2 - 1.5 - 1)
        ok = bearing >= 0.75; fails += not ok
        print(f"{d.name} | {b['name']} | slat bearing on each ledger {bearing:.4g}\" (at least 3/4\") | {'PASS' if ok else 'FAIL'}")
print('failures', fails)
sys.exit(1 if fails else 0)
