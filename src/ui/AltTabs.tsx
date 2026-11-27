// Design alternatives, beside the room tabs: which version of the design is on screen (and so priced,
// proposed, cut and released), with a copy of it made into a new one in a click.
import { useStore } from '../store';
import { addAlt, altTabs, removeAlt, renameAlt, switchAlt } from '../model/alternatives';
import { askConfirm } from './Confirm';

export function AltTabs() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const tabs = altTabs(project);
  const clear = () => useStore.setState({ selectedId: null, group: [], editing: null });
  const add = () => {
    const name = window.prompt('Name the new alternative (a copy of the design on screen):', `Design ${String.fromCharCode(65 + tabs.length)}`);
    if (name == null) return;
    clear();
    commit((p) => addAlt(p, name));
  };
  if (tabs.length < 2) return <button className="mini room-add" onClick={add} title="Another version of the whole design in this job (inset vs overlay, with or without the island). Only the one on screen is priced, ordered and released.">+ Alternative</button>;
  const active = tabs.find((t) => t.active)!;
  // Which one went to production, and which the client approved: never the same as "on screen" by accident
  const released = project.release?.released?.altId;
  const sv = project.portal?.status?.signed?.version;
  const signed = sv != null ? project.portal?.published?.[String(sv)]?.altId : undefined;
  return (
    <span className="alts" title="Only the alternative on screen is priced, proposed, cut, ordered and released">
      <select aria-label="Design alternative" value={active.id} onChange={(e) => { clear(); commit((p) => switchAlt(p, e.target.value)); }}>
        {tabs.map((t) => <option key={t.id} value={t.id}>{t.name}{released === t.id ? ' (released)' : ''}{signed === t.id ? ' (signed)' : ''}</option>)}
      </select>
      <button className="mini" title="A copy of this alternative" onClick={add}>+</button>
      <button className="mini" title="Rename this alternative" onClick={() => { const n = window.prompt('Alternative name:', active.name); if (n?.trim()) commit((p) => renameAlt(p, active.id, n)); }}>✎</button>
      <button className="mini" title="Remove this alternative" onClick={async () => { if (await askConfirm(`Remove ${active.name}? Its design goes with it (Undo brings it back).`, 'Remove it')) { clear(); commit((p) => removeAlt(p, active.id)); } }}>×</button>
    </span>
  );
}
