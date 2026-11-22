// The color under a furniture piece's finish: a stain picked from the usual ones (or matched to a
// sample by eye), or a paint color. Shown beside the finish choice, with a swatch of how it reads on
// the species.
import { stains, finishedColor, type WoodFinish } from '../model/stains';
import { Field } from './fields';
import { useStore } from '../store';

export function StainFields({ id, value, onChange }: { id: string; value: WoodFinish; onChange: (patch: Partial<WoodFinish>) => void }) {
  // Painted pieces match the cabinets unless a color is picked
  const paint = useStore((s) => s.project.finishes.paint);
  if (value.finish !== 'stain' && value.finish !== 'paint') return null;
  const swatch = finishedColor(value, paint);
  const chip = <span aria-hidden style={{ display: 'inline-block', width: 34, height: 22, borderRadius: 4, border: '1px solid #0002', background: swatch, verticalAlign: 'middle' }} />;
  if (value.finish === 'paint') return (
    <Field label="Paint color" htmlFor={`${id}-paint`}>
      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input id={`${id}-paint`} type="color" value={value.paintHex ?? paint ?? '#ece8df'} onChange={(e) => onChange({ paintHex: e.target.value })} />
        {value.paintHex && <button className="mini" onClick={() => onChange({ paintHex: undefined })}>Match the cabinets</button>}
      </span>
    </Field>
  );
  return (
    <>
      <Field label="Stain" htmlFor={`${id}-stain`}>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select id={`${id}-stain`} value={value.stain ?? 'natural'} onChange={(e) => onChange({ stain: e.target.value })}>
            {stains.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="custom">Custom: match a sample</option>
          </select>
          {chip}
        </span>
      </Field>
      {value.stain === 'custom' && (
        <Field label="Matched color" htmlFor={`${id}-shex`} hint="Hold the stain sample up to the screen and match it">
          <input id={`${id}-shex`} type="color" value={value.stainHex ?? swatch} onChange={(e) => onChange({ stainHex: e.target.value })} />
        </Field>
      )}
    </>
  );
}
