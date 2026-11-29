"""Independent check of case-piece fronts and hardware (CS-601, CS-602) in the benchmark exports.

Works from each piece's inputs in project.json alone (no application code) and compares with the
exported outputs/furniture-assemblies.csv (or, before 6.1c, furniture-components.csv) and
outputs/furniture-hardware.csv. Overlay fronts only:
1/8" gaps between fronts; a front over 24" wide takes two knobs or pulls; a door opening whose front
is over 24" is a pair. Usage: python3 -I verify-furniture.py review-build/benchmarks
"""
import csv, json, sys, pathlib
from collections import Counter

GAP, PULL2, PAIR = 0.125, 24.0, 24.0
r4 = lambda v: round(v, 4)
root = pathlib.Path(sys.argv[1]); fails = 0
for d in sorted(root.glob('[0-9]*')):
    p = json.loads((d / 'project.json').read_text())
    for c in p.get('cases') or []:
        if c.get('fronts', 'overlay') != 'overlay': print(d.name, c['name'], 'inset: not covered'); continue
        cw = c['width'] - 2 * c['overhang']; face = c['height'] - c['topT'] - c['baseH']
        fixed = sum(r['h'] for r in c['rows'] if r['h'] is not None); free = sum(1 for r in c['rows'] if r['h'] is None)
        each = (face - fixed) / free if free else 0
        fronts, doors, pulls = Counter(), Counter(), 0
        for r in c['rows']:
            h = r['h'] if r['h'] is not None else each
            for _ in range(r['split']):
                w = cw / r['split'] - GAP; fh = h - GAP
                if r['type'] == 'drawer': fronts[(r4(w), r4(fh))] += 1; pulls += 2 if w > PULL2 else 1
                elif r['type'] == 'doors':
                    leaves = 2 if w > PAIR else 1; lw = (w - GAP) / 2 if leaves == 2 else w
                    doors[(r4(fh), r4(lw))] += leaves; pulls += leaves
        comp = [x for x in csv.DictReader((d / 'outputs/furniture-components.csv').open()) if x['Piece'] == c['name']]
        asm = d / 'outputs/furniture-assemblies.csv'
        if asm.exists():  # 6.1c on: fronts and doors are assemblies (a five-piece front is stiles, rails and a panel)
            rows_a = [x for x in csv.DictReader(asm.open()) if x['Piece'] == c['name'] and x['Kind']]
            got_f, got_d = Counter(), Counter()
            for x in rows_a:
                if x['Kind'] == 'drawer': got_f[(r4(float(x['Front W'])), r4(float(x['Front H'])))] += int(x['Qty'])
                else: got_d[(r4(float(x['Front H'])), r4(float(x['Front W'])))] += int(x['Qty'])
        else:
            got_f = Counter({(r4(float(x['Finished L'])), r4(float(x['Finished W']))): int(x['Qty']) for x in comp if x['Component'] == 'Drawer front'})
            got_d = Counter({(r4(float(x['Finished L'])), r4(float(x['Finished W']))): int(x['Qty']) for x in comp if x['Component'] == 'Door'})
        hw = {x['Item']: int(x['Qty']) for x in csv.DictReader((d / 'outputs/furniture-hardware.csv').open()) if x['Piece'] == c['name']} if (d / 'outputs/furniture-hardware.csv').exists() else {}
        want_pulls = 0 if c.get('hardware') == 'none' else pulls
        got_pulls = hw.get('Knobs', hw.get('Pulls', 0))
        rows = [('drawer fronts', dict(fronts), dict(got_f)), ('doors', dict(doors), dict(got_d)), ('knobs/pulls', want_pulls, got_pulls),
                ('drawer slides (pairs)', sum(fronts.values()), hw.get('Drawer slides (pairs)', 0)), ('hinges', 2 * sum(doors.values()), hw.get('Hinges', 0))]
        for what, want, got in rows:
            ok = want == got; fails += not ok
            print(f"{d.name} | {c['name']} | {what}: expected {want} | exported {got} | {'PASS' if ok else 'FAIL'}")
print('failures', fails)
sys.exit(1 if fails else 0)
