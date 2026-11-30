// Materials by part (6.6b): for each component of a table or case piece, a species (blank = the piece's own,
// as before) and the grain (along the part, as usual, or across it). The checks that follow from it (short
// grain, which way a top moves) show with the piece's other checks.
import { componentLabels, type ComponentMaterials } from '../model/componentMaterial';
import type { TablePart } from '../model/tableParts';
import { tableSpecies } from '../model/tableParts';

export function ComponentMaterialsEditor({ id, parts, component, value, put }: { id: string; parts: TablePart[]; component: (p: TablePart) => string | null; value: ComponentMaterials | undefined; put: (v: ComponentMaterials | undefined) => void }) {
  const keys = [...new Set(parts.filter((p) => p.qty > 0).map(component).filter((k): k is string => !!k))];
  if (!keys.length) return null;
  const set = (k: string, patch: { species?: string; grain?: 'length' | 'width' }) => {
    const next = { ...(value ?? {}), [k]: { ...(value?.[k] ?? {}), ...patch } };
    // Back to the default: the entry goes, and with none left the piece has no choices at all (exactly as before)
    if (!next[k].species?.trim() && next[k].grain !== 'width') delete next[k];
    put(Object.keys(next).length ? next : undefined);
  };
  const set_ = Object.keys(value ?? {}).length;
  return (
    <details className="component-materials" open={!!set_}>
      <summary>Materials by part{set_ ? ` (${set_} set)` : ''}</summary>
      <p className="hint">A different species or the grain across for a part. Blank: the piece’s species, grain along the part.</p>
      <datalist id={`${id}-sp`}>{tableSpecies.map((x) => <option key={x.name} value={x.name} />)}</datalist>
      <table className="mini-table"><tbody>{keys.map((k) => (
        <tr key={k}>
          <th scope="row">{componentLabels[k] ?? k}</th>
          <td><input aria-label={`${componentLabels[k] ?? k}: species`} list={`${id}-sp`} placeholder="the piece’s" value={value?.[k]?.species ?? ''} onChange={(e) => set(k, { species: e.target.value })} /></td>
          <td><select aria-label={`${componentLabels[k] ?? k}: grain`} value={value?.[k]?.grain ?? 'length'} onChange={(e) => set(k, { grain: e.target.value as 'length' | 'width' })}><option value="length">Grain along</option><option value="width">Grain across</option></select></td>
        </tr>
      ))}</tbody></table>
    </details>
  );
}
