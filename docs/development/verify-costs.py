"""Independent check of the cost reconciliation (work package 6.3: CS-605, CS-613) in the benchmark exports.

Recomputes each benchmark's itemized direct cost from outputs/estimate.json's own lines (materials, hours) and
the rates in inputs.md (laborCost, purchaseTax), with the classification rules written out below and no
application code, and compares with outputs/cost-reconciliation.json and estimate.json's manufacturingCost.
The finisher's and electrician's cost to the shop are taken from estimate.json's totals (painterCost,
electricianCost): they are inputs to the cost, stated there.

Rules:
  material line category, by its label (without any "Piece: " prefix), first match wins:
    finishing (subcontract): "finishing (by others)" or "painter"; other subcontractors: upholster, cushion;
    other direct: staging, protection, rental, scaffold; consumables: supplies, glue, abrasive, finish materials,
    sandpaper, caulk; hardware and purchased: eagle, drawer box, hinge, slide, knob, pull, fastener, hardware,
    bracket, ladder, led, light, driver, countertop, rod, lock; sheet: plywood, sheet, mdf, melamine;
    solid: lumber, stock, solid wood, board, moulding, molding, hardwood; else other direct.
  status: a missing price with some cost = partly priced, with none = unknown; left out, customer-supplied or
    no cost (with a reason) = so; otherwise $0 = unknown; complete = no unknown or partly priced line.
  tax = purchaseTax x every material line; labor = hours x laborCost: shop (not install), install (install, not
    "deliver"), delivery (install and "deliver").
  direct cost = all of these + finisher + electrician; gross profit = selling price - direct cost; margin = / price.
Usage: python3 -I verify-costs.py review-build/benchmarks
"""
import json, re, sys, pathlib

root = pathlib.Path(sys.argv[1]); fails = 0; n = 0
RULES = [('finishing', r'finishing \(by others\)|painter'), ('otherSubs', r'upholster|cushion'), ('otherDirect', r'staging|protection|rental|scaffold'),
         ('consumables', r'supplies|glue|abrasive|finish materials|sandpaper|caulk'),
         ('hardware', r'eagle|drawer box|hinge|slide|knob|pull|fastener|hardware|bracket|ladder|led|light|driver|countertop|rod\b|lock'),
         ('sheet', r'plywood|sheet|mdf|melamine'), ('solid', r'lumber|stock|solid wood|board|moulding|molding|hardwood')]
def cat(label):
    l = re.sub(r'^[^:]*: ', '', label)
    for c, rx in RULES:
        if re.search(rx, l, re.I): return c
    return 'otherDirect'
def status(m):
    if m.get('missing'): return 'partial' if m['cost'] > 0 else 'unknown'
    if m.get('excluded') or m.get('customer') or m.get('noCost'): return 'set'
    return 'unknown' if not m['cost'] > 0 else 'priced'
def check(what, got, want, tol=0.005):
    global fails
    ok = abs(got - want) <= tol if isinstance(want, float) else got == want
    fails += not ok
    if not ok: print(f'  FAIL {what}: got {got}, want {want}')
    return ok

for d in sorted(root.glob('[0-9]*')):
    e = json.loads((d / 'outputs/estimate.json').read_text()); R = json.loads((d / 'outputs/cost-reconciliation.json').read_text())
    inp = dict(re.findall(r'^\| (\w+) \| ([^|]+) \|', (d / 'inputs.md').read_text(), re.M))
    rate, tax = float(inp['laborCost']), float(inp['purchaseTax'])
    if e['extras']: print(d.name, 'has additional work: not covered'); continue
    n += 1
    cats = {}
    add = lambda c, v: cats.__setitem__(c, cats.get(c, 0) + v)
    for m in e['materials']: add(cat(m['label']), m['cost'])
    add('tax', sum(m['cost'] for m in e['materials']) * tax)
    for h in e['hours']:
        add('shopLabor' if not h.get('install') else 'delivery' if re.search('deliver', h['label'], re.I) else 'installLabor', h['hours'] * rate)
    t = e['totals']
    add('finishing', t['painterCost']); add('electrical', t['electricianCost'])
    direct = sum(cats.values())
    got = {c['id']: c['amount'] for c in R['categories']}
    ok = all(check(f"{d.name} {c}", got.get(c, 0.0), float(v)) for c, v in cats.items()) & all(check(f"{d.name} {c} (none expected)", float(v), 0.0) for c, v in got.items() if c not in cats)
    ok &= check(f'{d.name} direct cost = manufacturingCost', direct, float(t['manufacturingCost']))
    ok &= check(f'{d.name} direct cost in the reconciliation', R['directCost'], direct)
    ok &= check(f'{d.name} gross profit', R['grossProfit'], float(t['sellingPrice']) - direct)
    ok &= check(f'{d.name} margin', R['grossMargin'], (float(t['sellingPrice']) - direct) / float(t['sellingPrice']), 1e-9)
    complete = not any(status(m) in ('unknown', 'partial') for m in e['materials'])
    ok &= check(f'{d.name} complete', R['complete'], complete)
    print(f"{d.name} | direct {direct:,.2f} | price {float(t['sellingPrice']):,.2f} | gross profit {float(t['sellingPrice']) - direct:,.2f} | complete {complete} | {'PASS' if ok else 'FAIL'}")
print(f'benchmarks checked: {n}; failures {fails}')
sys.exit(1 if fails else 0)
