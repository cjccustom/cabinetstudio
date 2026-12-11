// W9 stages 4–6 in Design: the room's reference scan and its field measurements while the room is being
// designed (owner decision 4: not only from manufacturing release). A folding section of the room's
// inspector, shown only with the exchange feature on. Looking changes nothing: the scan's sizes are estimates
// and the readings are shown with who took them, how and when. Applying a scan (stage 6) is an explicit step
// in the same section (ScanApply.tsx), guarded by revision-based conflict protection (decision 5).
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { activeRoomId } from '../model/rooms';
import { useExchangeFlag } from '../exchange/flag';
import { useConsult } from './consult';
import { useReference } from './useReference';
import { ISection } from './InspectorSection';
import { ScanApply } from './ScanApply';
import type { ScanRevision } from '../exchange/reference';
import type { Location } from '../model/exchange';
import type { ComparedReading } from '../../vendor/mobile-exchange/scan-to-design/field-review.mjs';

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const inch = (n: number) => `${n.toFixed(2)}″`;
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}″`;
const SUBJECT: Record<string, string> = { width: 'Width', depth: 'Depth', height: 'Height' };

export function SiteReference() {
  const on = useExchangeFlag((f) => f.on);
  if (!on) return null;
  return <ISection id="room:site" title="Site scan & measurements"><Body /></ISection>;
}

function Body() {
  const ref = useReference();
  const project = useStore((s) => s.project);
  const { reference, setReference, show } = useConsult();
  const [error, setError] = useState('');
  const [applying, setApplying] = useState(false);
  const folder = useRef<HTMLInputElement>(null);
  useEffect(() => { folder.current?.setAttribute('webkitdirectory', ''); });
  const openFolder = (
    <label className="file-btn">
      <input ref={folder} type="file" multiple hidden onChange={(e) => { const l = e.target.files; setError(''); useConsult.getState().openFolder(l).catch((x: Error) => setError(x.message)); e.target.value = ''; }} />
      <span className="btn">Open the exchange folder…</span>
    </label>
  );
  if (ref.state === 'off') return null;
  if (ref.state === 'unbound') return (
    <div className="site-ref">
      <p className="hint">This room isn’t bound to a location in the exchange yet, so its scans and site measurements can’t be found.</p>
      <button className="mini" onClick={() => show(activeRoomId(project))}>Bind it in Clients › Consultation exchange…</button>
      <NewRooms />
    </div>
  );
  const place = `${ref.place.propertyName} › ${ref.place.floorName} › ${ref.place.roomName}`;
  if (ref.state === 'closed') return (
    <div className="site-ref">
      <p className="hint">Bound to <b>{place}</b>. Open this job’s exchange folder to see its scans and site measurements (read-only; it stays open until you reload).</p>
      {openFolder}
      {error && <p className="warn-text" role="alert">{error}</p>}
    </div>
  );
  if (ref.state === 'unusable') return (
    <div className="site-ref">
      <p className="warn-text" role="alert">{ref.reason}</p>
      {openFolder}
    </div>
  );
  const { revisions, revision, overlay, comparison, readings } = ref;
  return (
    <div className="site-ref" data-testid="site-ref">
      <p className="hint">Bound to <b>{place}</b>. From the approved archive; read-only. Scan sizes are <b>estimates</b>.</p>
      {!revisions.length && <p className="muted">No scans of this room in the approved archive.</p>}
      {revisions.length > 0 && (
        <>
          <label className="site-row">Scan
            <select aria-label="Scan revision" value={revision?.revisionID ?? ''} onChange={(e) => setReference({ revision: e.target.value })}>
              {revisions.map((r) => <option key={r.revisionID} value={r.revisionID}>{r.scanID} · revision {r.number} of {r.of}{r.latest ? ' (latest)' : ''} · {when(r.recordedAt)}</option>)}
            </select>
          </label>
          {revision && (
            <p className="muted site-prov">Revision <code>{revision.revisionID}</code>{revision.previousRevisionID && <> (after <code>{revision.previousRevisionID}</code>)</>}, captured {when(revision.recordedAt)} against issued revision <code>{revision.issuedRevisionID.slice(0, 8)}</code>; from {revision.returnFile.slice(0, 12)}…{revision.sharedCaptureSpace ? '; verified shared capture space' : ''}.</p>
          )}
          {revision && !revision.latest && <p className="warn-text">A later revision of this scan supersedes this one.</p>}
          {revision?.earlierIssue && <p className="warn-text">Captured against an earlier issued revision of the design.</p>}
          {ref.error && <p className="warn-text" role="alert">This scan can’t be shown: {ref.error}</p>}
          <label className="check-inline"><input type="checkbox" checked={reference.show} onChange={(e) => setReference({ show: e.target.checked })} /> Show it over the plan and 3D views</label>
          <div className="site-row" role="group" aria-label="Alignment">
            <span>Alignment</span>
            <label className="check-inline"><input type="radio" name="ref-align" checked={reference.align.mode === 'fit'} onChange={() => setReference({ align: { mode: 'fit', quarter: reference.align.quarter } })} /> Fitted</label>
            <label className="check-inline"><input type="radio" name="ref-align" checked={reference.align.mode === 'capture'} onChange={() => setReference({ align: { mode: 'capture', quarter: 0 } })} /> As captured</label>
            {reference.align.mode === 'fit' && <button className="mini" onClick={() => setReference({ align: { mode: 'fit', quarter: ((reference.align.quarter + 1) % 4) as 0 | 1 | 2 | 3 } })}>Turn 90°</button>}
          </div>
          {overlay && <p className="muted" data-testid="ref-alignment">{overlay.alignment.text}.</p>}
          {overlay && (
            <>
              <table className="site-table" aria-label="Estimated room size">
                <thead><tr><th></th><th>Design</th><th>Scan (estimated)</th><th>Difference</th></tr></thead>
                <tbody>
                  {overlay.estimates.length ? overlay.estimates.map((e) => (
                    <tr key={e.subject}><td>{SUBJECT[e.subject]}</td><td>{inch(e.design)}</td><td>≈{inch(e.estimate)}</td><td>{signed(e.estimate - e.design)}</td></tr>
                  )) : <tr><td colSpan={4} className="muted">No size estimate: {overlay.alignment.mode === 'capture' ? 'the capture isn’t aligned to the design (use Fitted).' : 'the capture isn’t a plain four-wall room.'}</td></tr>}
                </tbody>
              </table>
              {overlay.unresolved.length > 0 && (
                <div className="site-unresolved" data-testid="ref-unresolved">
                  <p><b>Unresolved geometry</b> <span className="muted">(dashed, in magenta, on the views)</span></p>
                  <ul>{overlay.unresolved.map((u) => <li key={u.code}>{u.text}{u.featureIDs.length ? <span className="muted"> ({u.featureIDs.length})</span> : null}</li>)}</ul>
                </div>
              )}
            </>
          )}
        </>
      )}
      <h4>Site measurements</h4>
      {comparison ? (
        <table className="site-table" aria-label="Site measurements">
          <thead><tr><th></th><th>Reading</th><th>How</th><th>Standing</th><th>vs scan</th></tr></thead>
          <tbody>
            {comparison.rows.map((row) => row.field.length ? row.field.map((f, i) => (
              <tr key={f.id} className={row.verifiedDisagreement || row.scanDisagreement ? 'flag' : undefined}>
                {i === 0 && <td rowSpan={row.field.length}>{SUBJECT[row.subject]}{row.verifiedDisagreement && <div className="warn-text">Verified readings disagree</div>}{row.scanDisagreement && <div className="warn-text">Differs from the scan</div>}</td>}
                <td>{reading(f)}</td><td title={f.reference}>{f.instrument}; {f.reference}</td><td>{standing(f)}</td>
                <td>{f.deltaFromScanInches == null ? '—' : signed(f.deltaFromScanInches)}</td>
              </tr>
            )) : (
              <tr key={row.subject}><td>{SUBJECT[row.subject]}</td><td colSpan={4} className="muted">No field reading.</td></tr>
            ))}
          </tbody>
        </table>
      ) : readings.length ? (
        <ul>{readings.map((r) => <li key={r.id}>{SUBJECT[r.subject]}: {r.value} {r.unit}, {r.instrument}, {r.standing === 'verified' ? `verified by ${r.observer}` : 'manual, not verified'}</li>)}</ul>
      ) : <p className="muted">No field measurements for this room in the approved archive.</p>}
      {revision && !applying && (
        <div className="site-row">
          <button className="mini" data-testid="start-update" onClick={() => setApplying(true)}>Update this room from this scan…</button>
          <span className="muted">You decide each size; nothing changes until you apply.</span>
        </div>
      )}
      {revision && applying && <ScanApply key={`${revision.revisionID}|${reference.align.mode}|${reference.align.quarter}`} kind="update-room" location={{ propertyID: ref.place.propertyID, floorID: ref.place.floorID, roomID: ref.place.roomID }} rev={revision} align={reference.align} onClose={() => setApplying(false)} />}
      <NewRooms />
    </div>
  );
}

function reading(f: ComparedReading) {
  return f.unit === 'mm' ? <>{f.value} mm <span className="muted">({inch(f.valueInches)})</span></> : <>{inch(f.value)}</>;
}
function standing(f: ComparedReading) {
  return f.standing === 'verified' ? <>Verified by {f.observer}, {when(f.verifiedAt)}</> : <span className="muted">Manual, not verified</span>;
}

/** On the design view while the reference scan is shown: which scan, which revision, how it's placed, and that it's an estimate. */
export function ReferenceBadge() {
  const ref = useReference();
  const show = useConsult((c) => c.reference.show);
  const present = useStore((s) => s.present);
  const view = useStore((s) => s.view);
  if (present || !show || ref.state !== 'ready' || !ref.overlay || !ref.revision || (view !== 'plan' && view !== '3d')) return null;
  const { revision, overlay } = ref;
  return (
    <div className="ref-badge" role="status" data-testid="ref-badge">
      <b>Reference scan</b> {revision.scanID} · revision {revision.number} of {revision.of}{revision.latest ? '' : ' (superseded)'}
      <span> · {overlay.alignment.mode === 'fit' ? `fitted${overlay.alignment.quarter ? `, turned ${overlay.alignment.quarter * 90}°` : ''}` : 'as captured'}</span>
      <span> · estimated · read-only</span>
      {overlay.unresolved.length > 0 && <span className="ref-badge-flag"> · {overlay.unresolved.length} unresolved</span>}
    </div>
  );
}

/** Locations scanned in the exchange that no room of the job is yet: offered as new rooms from their scans. */
function NewRooms() {
  const { ws, api } = useConsult();
  const project = useStore((s) => s.project);
  const [open, setOpen] = useState<{ location: Location; rev: ScanRevision } | null>(null);
  const [quarter, setQuarter] = useState<0 | 1 | 2 | 3>(0);
  if (!ws || !api || ws.problems.length || ws.projectID !== project.projectId) return null;
  const bound = Object.values(project.exchange?.rooms ?? {});
  const free = ws.locations.filter((r) => !r.retired && !bound.some((b) => b.propertyID === r.location.propertyID && b.floorID === r.location.floorID && b.roomID === r.location.roomID));
  let rows: { place: (typeof free)[number]; rev: ScanRevision }[] = [];
  try { rows = free.map((place) => ({ place, rev: api.scanRevisions(ws, place.location).filter((r) => r.latest).pop()! })).filter((x) => x.rev); } catch { return null; }
  if (!rows.length) return null;
  return (
    <div className="site-new" data-testid="new-rooms">
      <h4>Scanned rooms not in this job</h4>
      {rows.map(({ place, rev }) => {
        const here = open && open.rev.revisionID === rev.revisionID;
        return (
          <div key={rev.revisionID}>
            <div className="site-row"><span>{place.propertyName} › {place.floorName} › <b>{place.roomName}</b> <span className="muted">({rev.scanID}, revision {rev.number} of {rev.of})</span></span>
              {!here && <button className="mini" onClick={() => setOpen({ location: place.location, rev })}>Create a room from its scan…</button>}
              {here && <button className="mini" onClick={() => setQuarter(((quarter + 1) % 4) as 0 | 1 | 2 | 3)}>Turn 90°</button>}
            </div>
            {here && <ScanApply key={`${rev.revisionID}|${quarter}`} kind="new-room" location={place.location} rev={rev} align={{ mode: 'fit', quarter }} onClose={() => setOpen(null)} />}
          </div>
        );
      })}
    </div>
  );
}
