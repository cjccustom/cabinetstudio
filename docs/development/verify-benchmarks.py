import csv,json,itertools,sys, pathlib,math
root=pathlib.Path(sys.argv[1]); rows=[]; details=[]
for d in sorted(root.glob('[0-9]*')):
 p=json.loads((d/'project.json').read_text()); o=d/'outputs'; e=json.loads((o/'estimate.json').read_text()); t=e['totals']; m=sum(x['cost'] for x in e['materials'])*(1+t['tax']); sh=sum(x['hours'] for x in e['hours'] if not x['install']); ih=sum(x['hours'] for x in e['hours'] if x['install']); math_ok=all(abs(a-b)<.01 for a,b in [(m,t['materialCost']),(sh,t['shopHours']),(ih,t['installHours'])]); bf=''; panel_checks=0; panel_fail=0; area_checks=0; area_fail=0; collisions=[]; v={}
 if (o/'furniture-components.csv').exists():
  cs=list(csv.DictReader((o/'furniture-components.csv').open())); lumber=[x for x in cs if 'sheet' not in x['Stock'].lower() and float(x['BF each'])>0]; bf=round(sum(float(x['Qty'])*float(x['Rough L'])*float(x['Rough W'])*float(x['Rough T'])/144 for x in lumber),4)
 if (o/'cutlist.csv').exists():
  c=list(csv.DictReader((o/'cutlist.csv').open())); s=p['settings']; rooms=[(p.get('roomName','Room'),p)]+[(r['name'],r) for r in p.get('rooms',[]) if r['id']!=p.get('roomId')];
  for name,r in rooms:
   for cab in r['cabinets']:
    if cab['kind'] in ('mantel','pilaster','shelf') or cab.get('overrides') or cab.get('scribeLeft') or cab.get('scribeRight'):continue
    w=cab['width']-2*s['boxThickness']-2*s['ffOverhang']+2*s['dadoDepth']; depth=cab['depth']-(0 if s.get('construction')=='frameless' else s['ffThickness'])-max(s['backRabbetWidth'],s['backThickness']);
    for x in c:
     if x['Room']==name and x['Label']==cab['name']+' Bottom':
      panel_checks+=1; ok=abs(float(x['Length (with grain)'])-w)<.001 and abs(float(x['Width'])-depth)<.001;panel_fail+=not ok;details.append([d.name,name,cab['name'],w,depth,x['Length (with grain)'],x['Width'],'PASS' if ok else 'CHECK'])
   for a,b in itertools.combinations(r['cabinets'],2):
    if a['wall']!=b['wall'] or a['kind']=='mantel' or b['kind']=='mantel':continue
    x=min(a['offset']+a['width'],b['offset']+b['width'])-max(a['offset'],b['offset']); y=min(a['elevation']+a['height'],b['elevation']+b['height'])-max(a['elevation'],b['elevation']);
    if x>0.01 and y>0.01:collisions.append(f'{name}: {a["name"]}/{b["name"]} {x:g}in horizontal x {y:g}in vertical')
  sj=json.loads((o/'sheets.json').read_text());
  for r in sj['rooms']:
   for ma in r['materials']:
    # Only uniform stock sizes; area is a necessary bound, not a nesting proof.
    if len(ma['stock'])!=1:continue
    l,w=map(float,ma['stock'][0].split('×')); area=sum(float(x['Length (with grain)'])*float(x['Width']) for x in c if x['Room']==r['room'] and x['Material']==ma['material']);area_checks+=1;area_fail+=area>l*w*ma['sheets']+.01
  v=json.loads((o/'validation.json').read_text())
 rows.append([d.name,t['sellingPrice'],round(m,2),round(t['materialCost'],2),round(sh,3),round(ih,3),math_ok,bf,panel_checks,panel_fail,area_checks,area_fail,len(v.get('designChecks',[])),len(v.get('hardwareProblems',[])),'; '.join(collisions)])
for fn,header,data in [('benchmark-results.csv',['Benchmark','Selling price','Recomputed taxed materials','Reported taxed materials','Recomputed shop hours','Recomputed install hours','Arithmetic pass','Recomputed rough BF (lumber only)','Bottom checks','Bottom mismatches','Sheet area checks','Sheet area failures','Reported design checks','Reported hardware problems','Same-wall rectangle collisions'],rows),('bottom-panel-checks.csv',['Benchmark','Room','Cabinet','Expected length','Expected depth','Export length','Export depth','Result'],details)]:
 with open(fn,'w') as f: w=csv.writer(f);w.writerow(header);w.writerows(data)
print(*rows,sep='\n'); print('Bottom totals',len(details),sum(r[-1]!='PASS' for r in details))
