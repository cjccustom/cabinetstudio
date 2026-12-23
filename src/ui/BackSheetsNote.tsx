// The back plywood check on screen: the 1/2" sheets' yield and whether backs from the case plywood
// would buy less. Advice only; the switch is one click and Undo puts it back.
import { useMemo } from 'react';
import { useStore } from '../store';
import { backAdvice } from '../model/backSheets';

export function BackSheetsNote({ compact = false }: { compact?: boolean }) {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const a = useMemo(() => backAdvice(project), [project]);
  if (a.verdict === 'none' || (compact && a.verdict !== 'switch')) return null;
  const use = () => commit((p) => ({ ...p, settings: { ...p.settings, backThickness: p.settings.boxThickness } }));
  if (compact) return <p className="hint back-sheets">Sheet goods: {a.text} See Shop › Cut lists to switch.</p>;
  return (
    <div className={`back-sheets${a.verdict === 'switch' ? ' attention' : ''}`} role="note">
      <b>{a.verdict === 'switch' ? `Backs from ${a.altMaterial} would cost less` : a.verdict === 'low-yield' ? `Low yield on ${a.backMaterial}` : `${a.backMaterial} backs`}</b>
      <p>{a.text}</p>
      {a.verdict === 'switch' && (
        <>
          <button className="mini" onClick={use}>Use {a.altMaterial.split(' ')[0]} backs for this job</button>
          <p className="hint">Changes the job's back thickness for every cabinet that follows the job standard: the back sits in a {a.altMaterial.split(' ')[0]} rabbet, and the drawings, cut list and estimate update. Undo puts it back.</p>
        </>
      )}
    </div>
  );
}
