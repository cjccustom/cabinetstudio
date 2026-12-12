// W9 stage 6: applying an approved scan to the design, inside Design › the room's "Site scan & measurements"
// section (no new toolbar or tab). Two workflows: update the room on screen from its scan, or create a room
// for a scanned location that isn't in the job yet. The person decides every dimension (the design's value,
// or one exact field-verified reading; for a new room, the scan's estimate), with a reason wherever readings
// or the scan disagree; sees the before-and-after of dimensions, walls, openings and the cabinets and openings
// it would affect; and applies it as one step that Undo restores. Codex's modules do the planning and refuse
// anything stale; see src/exchange/apply.ts and roomState.ts.
import { useMemo, useState } from 'react';
import { useLocalSave, useStore } from '../store';
import { useConsult } from './consult';
import type { ApplyKind, ApplySetup } from '../exchange/apply';
import type { AlignChoice, ScanRevision } from '../exchange/reference';
import type { Location } from '../model/exchange';
import type { MeasurementChoice, Subject } from '../../mobile-exchange/scan-to-design/room-application.mjs';

const inch = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '—' : `${n.toFixed(2)}″`);
const SUBJECT: Record<Subject, string> = { width: 'Width', depth: 'Depth', height: 'Height' };

export function ScanApply({ kind, location, rev, align, onClose }: { kind: ApplyKind; location: Location; rev: ScanRevision; align: AlignChoice; onClose: () => void }) {
  const { ws, api } = useConsult();
  const project = useStore((s) => s.project);
  const blocked = useLocalSave((s) => s.blocked || s.elsewhere || s.held);
  // The preview is made once, from the job as it is now; applying checks the job still is exactly that
  const [made, setMade] = useState(0);
  // Keyed by the revision's identity, never the object (rebuilt on every render): a preview is only remade when asked
  const made0 = useMemo((): { setup: ApplySetup; at: typeof project } | { error: string } => {
    const at = useStore.getState().project;
    try { return { setup: api!.prepareApplication(ws!, at, { kind, location, rev, align }), at }; } catch (e) { return { error: (e as Error).message }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, ws, kind, rev.returnFile, rev.revisionID, align.mode, align.quarter, made]);
  const [choices, setChoices] = useState<MeasurementChoice[]>(() => (['width', 'depth', 'height'] as Subject[]).map((subject) => ({ subject, action: 'keep-design' })));
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (!ws || !api) return null;
  if ('error' in made0) return <div className="scan-apply" role="alert"><p className="warn-text">This scan can’t be previewed: {made0.error}</p><button className="mini" onClick={onClose}>Close</button></div>;
  const { setup, at } = made0;
  // The before-and-after is of the job as previewed; the guard below compares it with the job now
  const pv = api.previewApplication(setup, at, choices);
  const live = api.guardApplication({ project, ws, location: setup.location, roomId: setup.roomId, base: setup.base, generation: setup.generation, savesBlocked: blocked });
  const set = (subject: Subject, patch: Partial<MeasurementChoice>) => { setResult(null); setChoices((cs) => cs.map((c) => (c.subject === subject ? { ...c, ...patch } : c))); };
  const apply = () => {
    if (!pv.action) return;
    const out = api.commitApplication(ws, useStore.getState().project, setup, pv.action, choices, { savesBlocked: useLocalSave.getState().blocked || useLocalSave.getState().elsewhere || useLocalSave.getState().held });
    if ('errors' in out) { setResult({ ok: false, text: out.errors.join(' ') }); return; }
    useStore.getState().commit(() => out.project);
    setResult({ ok: true, text: kind === 'new-room' ? `Created ${setup.roomName} from the scan and bound it to its location. Undo (Ctrl+Z / ⌘Z) removes it again.` : 'Applied to the room. Undo (Ctrl+Z / ⌘Z) restores its previous size exactly.' });
  };
  const title = kind === 'new-room' ? `New room “${setup.roomName}” from ${rev.scanID}` : `Update this room from ${rev.scanID}`;
  return (
    <div className="scan-apply" data-testid="scan-apply" role="group" aria-label={title}>
      <h4>{title} <span className="muted">· revision {rev.number} of {rev.of}</span></h4>
      <p className="muted">{setup.alignment.text}.</p>
      {result && <p className={result.ok ? 'ok-text' : 'warn-text'} role={result.ok ? 'status' : 'alert'} data-testid="apply-result">{result.text}</p>}
      {result?.ok ? <button className="mini" onClick={onClose}>Done</button> : setup.reasons.length ? (
        <>
          <p className="warn-text">Reference only, not applied:</p>
          <ul className="site-unresolved">{setup.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          <button className="mini" onClick={onClose}>Close</button>
        </>
      ) : (
        <>
          <table className="site-table" aria-label="Decisions">
            <thead><tr><th></th><th>{kind === 'new-room' ? 'Scan (estimated)' : 'Design'}</th><th>Take</th><th>Reason</th></tr></thead>
            <tbody>
              {pv.rows.map((r) => {
                const row = setup.comparison?.rows.find((x) => x.subject === r.subject);
                const c = choices.find((x) => x.subject === r.subject)!;
                const flagged = !!row && (row.scanDisagreement || row.verifiedDisagreement);
                const needs = flagged || c.action === 'use-verified';
                const value = c.action === 'use-verified' ? c.observationID! : 'keep';
                return (
                  <tr key={r.subject} className={flagged ? 'flag' : undefined}>
                    <td>{SUBJECT[r.subject]}{flagged && <div className="warn-text">{row!.verifiedDisagreement ? 'Readings disagree' : 'Differs from the scan'}</div>}</td>
                    <td>{kind === 'new-room' ? `≈${inch(r.estimate)}` : inch(r.before)}{kind === 'update-room' && <div className="muted">scan ≈{inch(r.estimate)}</div>}</td>
                    <td>
                      <select aria-label={`${SUBJECT[r.subject]}: what to take`} value={value} onChange={(e) => set(r.subject, e.target.value === 'keep' ? { action: 'keep-design', observationID: undefined } : { action: 'use-verified', observationID: e.target.value })}>
                        <option value="keep">{kind === 'new-room' ? `The scan’s estimate, ≈${inch(r.estimate)}` : `Keep the design’s ${inch(r.before)}`}</option>
                        {(row?.field ?? []).map((f) => (
                          <option key={f.id} value={f.id} disabled={f.standing !== 'verified'}>
                            {f.unit === 'mm' ? `${f.value} mm (${inch(f.valueInches)})` : inch(f.value)}, {f.instrument}, {f.standing === 'verified' ? `verified by ${f.observer}` : 'manual, not verified (can’t be applied)'}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td><input aria-label={`${SUBJECT[r.subject]}: reason`} placeholder={needs ? 'Required' : 'Optional'} value={c.reason ?? ''} maxLength={512} onChange={(e) => set(r.subject, { reason: e.target.value })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <table className="site-table" aria-label="Before and after">
            <thead><tr><th></th><th>Before</th><th>After</th></tr></thead>
            <tbody>
              {pv.rows.map((r) => <tr key={r.subject}><td>{SUBJECT[r.subject]}</td><td>{kind === 'new-room' ? 'new room' : inch(r.before)}</td><td><b>{inch(r.after)}</b>{r.reading ? <div className="muted">{r.reading}</div> : kind === 'new-room' && r.action === 'keep-design' ? <div className="muted">estimated</div> : null}</td></tr>)}
              {pv.walls.map((w) => <tr key={w.wall}><td>{w.wall[0].toUpperCase() + w.wall.slice(1)} wall</td><td>{kind === 'new-room' ? '—' : inch(w.before)}</td><td>{inch(w.after)}</td></tr>)}
            </tbody>
          </table>
          {pv.openings.length > 0 && (
            <div className="site-unresolved"><p><b>Openings</b></p><ul>{pv.openings.map((o, i) => <li key={i}>{o.name}: <span className="muted">{o.status}</span></li>)}</ul></div>
          )}
          {pv.affected.length > 0 && (
            <div className="site-unresolved" data-testid="apply-affected"><p><b>Affected</b></p>
              <ul>{pv.affected.map((a, i) => <li key={i} className={a.blocking ? 'warn-text' : undefined}>{a.blocking ? 'Blocks applying: ' : 'Check: '}{a.text}</li>)}</ul>
            </div>
          )}
          {pv.error && <p className="warn-text" role="alert" data-testid="apply-error">{pv.error}</p>}
          {live.length > 0 && <div className="warn-text" role="alert" data-testid="apply-stale">{live.map((m) => <p key={m}>{m}</p>)}<button className="mini" onClick={() => { setMade((n) => n + 1); setResult(null); }}>Make the preview again</button></div>}
          <div className="site-row">
            <button className="primary" disabled={!pv.ready || live.length > 0} onClick={apply}>{kind === 'new-room' ? 'Create the room' : 'Apply to this room'}</button>
            <button className="mini" onClick={onClose}>Cancel</button>
          </div>
          <p className="hint">Applied as one step: Undo restores it exactly. Cabinets are never moved. The scan’s estimates and every reading are kept with the job; nothing here counts as a site measurement for manufacturing release.</p>
        </>
      )}
    </div>
  );
}
