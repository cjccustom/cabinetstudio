// A cabinet's own construction (any shop standard changed for it alone), for one cabinet or several
// picked together. The fields come from the shared property list (model/cabinetProps), so the
// Inspector, the group panel and Match properties never disagree. With several cabinets, a field
// they don't agree on says "mixed"; changing it changes only that field, on all of them, as one undo.
import type { Cabinet, ShopSettings } from '../model/types';
import { cabinetProps, shared, type CabProp, type PropCategory } from '../model/cabinetProps';
import { useStore } from '../store';
import { fmt } from '../units';
import { Field, LengthInput } from './fields';

const SECTIONS: PropCategory[] = ['construction', 'doors', 'drawers', 'hardware', 'finish'];
const sectionTitle: Partial<Record<PropCategory, string>> = { construction: 'Case & face frame', doors: 'Doors', drawers: 'Drawers', hardware: 'Hardware', finish: 'Finish' };

/** Set one property on these cabinets, one undo. */
export function useApplyProp(cabs: Cabinet[]) {
  const commit = useStore((s) => s.commit);
  return (p: CabProp, v: unknown) => commit((proj) => ({ ...proj, cabinets: proj.cabinets.map((c) => (cabs.some((x) => x.id === c.id) ? p.write(c, v) : c)) }));
}

/** Change any shop standard for these cabinets only. Blank fields follow the job's shop standards. */
export function OverridesSection({ cabs, settings }: { cabs: Cabinet[]; settings: ShopSettings }) {
  const apply = useApplyProp(cabs);
  const many = cabs.length > 1;
  const count = new Set(cabs.flatMap((c) => Object.keys(c.overrides ?? {}))).size;
  const props = cabinetProps.filter((p) => p.override && SECTIONS.includes(p.category) && (p.kind === 'choice' || p.kind === 'length') && (!p.applies || cabs.some((c) => p.applies!(c, settings))));
  // The yes/no fields have their own places in the single-cabinet Inspector; here only for a group
  const bools = many ? cabinetProps.filter((p) => !p.override && p.kind === 'bool' && SECTIONS.includes(p.category)) : [];
  const id = (p: CabProp) => `ov-${p.id.replace(/\W/g, '-')}`;
  const editor = (p: CabProp) => {
    const { mixed, value } = shared(cabs, p);
    const job = settings[p.override!];
    const cls = mixed ? 'mixed' : value !== undefined ? 'overridden' : '';
    if (p.kind === 'choice') {
      const opts = p.options!();
      return (
        <Field key={p.id} label={p.label} htmlFor={id(p)}>
          <select id={id(p)} className={cls} value={mixed ? '__mixed' : value === undefined ? '' : String(value)} onChange={(e) => {
            if (e.target.value === '__mixed') return;
            const opt = opts.find((x) => String(x.v) === e.target.value);
            apply(p, opt ? opt.v : undefined);
          }}>
            {mixed && <option value="__mixed">Mixed</option>}
            <option value="">Job ({opts.find((x) => x.v === (job ?? opts[0].v))?.label ?? String(job)})</option>
            {opts.map((x) => <option key={String(x.v)} value={String(x.v)}>{x.label}</option>)}
          </select>
        </Field>
      );
    }
    return (
      <Field key={p.id} label={p.label} htmlFor={id(p)}>
        <LengthInput id={id(p)} value={mixed ? null : (value as number | undefined) ?? null} allowAuto placeholder={mixed ? 'mixed' : fmt(job as number)} onChange={(v) => apply(p, v ?? undefined)} />
      </Field>
    );
  };
  return (
    <details className="overrides" open={count > 0 || many}>
      <summary>Construction for {many ? `these ${cabs.length} cabinets` : 'this cabinet'}{count > 0 && <span className="badge-on">{count} changed</span>}</summary>
      <p className="hint">Blank fields follow the job’s shop standards. Fill one in to change it for {many ? 'these cabinets' : 'this cabinet'} only.{many ? ' “Mixed” means they differ now; changing it sets it on all of them and leaves everything else as it is.' : ''}</p>
      {SECTIONS.map((sec) => {
        const mine = props.filter((p) => p.category === sec);
        const flags = bools.filter((p) => p.category === sec);
        if (!mine.length && !flags.length) return null;
        return (
          <div key={sec} className="ov-group">
            <h4>{sectionTitle[sec]}</h4>
            <div className="grid2">{mine.filter((p) => p.kind === 'choice').map(editor)}</div>
            <div className="grid3">{mine.filter((p) => p.kind === 'length').map(editor)}</div>
            {flags.map((p) => {
              const { mixed, value } = shared(cabs, p);
              return <div key={p.id} className="checks"><label><input type="checkbox" checked={!mixed && !!value} ref={(el) => { if (el) el.indeterminate = mixed; }} onChange={(e) => apply(p, e.target.checked)} /> {p.label}{mixed ? ' (mixed)' : ''}</label></div>;
            })}
          </div>
        );
      })}
      {count > 0 && <button className="mini" onClick={() => useStore.getState().commit((proj) => ({ ...proj, cabinets: proj.cabinets.map((c) => (cabs.some((x) => x.id === c.id) ? { ...c, overrides: undefined } : c)) }))}>Reset to job standards</button>}
    </details>
  );
}
