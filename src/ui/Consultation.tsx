// W9 stage 3: the consultation review, in Clients › the job (owner decision 2), opened also from a room's
// menu in the Design outline. Only with "Consultation exchange (preview)" on in Settings.
//
// It reads an exchange workspace folder that Cabinet Studio Exchange keeps (the person picks it; it stays in
// memory until reload, never in storage: only the room binding is kept, in the project file). It shows three things
// as separate states, never one "synced": what was issued (read-only), what was approved into the archive, and
// a return previewed here (not approved: approval writes the archive and happens in Cabinet Studio Exchange).
// Binding a room to its exchange location is the one change it makes, and it is an ordinary undoable edit.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { roomTabs } from '../model/rooms';
import { bindRoom, checkBinding, currentLocation, refreshNames, sameLocation, suggestLocation, unbindRoom, type Location, type Registry, type RegistryRoom } from '../model/exchange';
import type { ExchangeFile, Visit } from '../exchange/port';
import { useExchangeFlag } from '../exchange/flag';
import { useConsult } from './consult';

type Port = typeof import('../exchange/port');
// The exchange code is loaded the first time it is used, so with the feature off it never runs
let port: Promise<Port> | null = null;
const loadPort = () => (port ??= import('../exchange/port'));

const MAX = 256 * 1024 * 1024;
const placeLabel = (r: { propertyName: string; floorName: string; roomName: string }) => `${r.propertyName} › ${r.floorName} › ${r.roomName}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const short = (id: string) => id.slice(0, 8);
const provenance: Record<string, string> = { estimated: 'estimated', tapeVerified: 'tape, verified', laserVerified: 'laser, verified' };

async function read(list: FileList | null): Promise<ExchangeFile[]> {
  const files = [...(list ?? [])];
  if (files.reduce((n, f) => n + f.size, 0) > MAX) throw new Error('These files are larger than 256 MB; open them in Cabinet Studio Exchange.');
  return Promise.all(files.map(async (f) => ({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}

export function ConsultationReview() {
  const on = useExchangeFlag((f) => f.on);
  if (!on) return null;
  return <Review />;
}

function Review() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const { ask, room: focusRoom, clearRoom, ws, setWs, preview, setPreview } = useConsult();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [choice, setChoice] = useState<Record<string, string>>({});
  const ref = useRef<HTMLDetailsElement>(null);
  const folder = useRef<HTMLInputElement>(null);

  // Asked for from the outline or ⌘K: open and bring into view
  useEffect(() => {
    if (!ask || !ref.current) return;
    ref.current.open = true;
    ref.current.scrollIntoView({ block: 'start' });
  }, [ask]);
  // webkitdirectory isn't in React's types
  useEffect(() => { folder.current?.setAttribute('webkitdirectory', ''); }, []);

  const registry: Registry | null = ws && !ws.problems.length ? { projectID: ws.projectID, authority: 'cabinet-studio.desktop', locations: ws.locations } : null;
  const tabs = roomTabs(project);
  const issues = registry ? checkBinding(project, registry) : [];
  const otherProject = !!ws && !!ws.projectID && ws.projectID !== project.projectId;
  const bound = project.exchange?.rooms ?? {};
  const roomName = (loc: Location) => {
    const id = Object.entries(bound).find(([, b]) => sameLocation(b, loc))?.[0];
    return id ? tabs.find((t) => t.id === id)?.name : undefined;
  };
  const placeName = (loc: Location) => { const r = ws?.locations.find((x) => sameLocation(x.location, loc)); return r ? placeLabel(r) : 'a location not in the registry'; };

  const open = async (list: FileList | null) => {
    setError(''); setPreview(null); setPreviewError('');
    const files = await read(list).catch((e: Error) => { setError(e.message); return null; });
    if (!files?.length) return;
    setBusy('Reading the exchange folder…');
    try {
      const p = await loadPort();
      const name = files[0].path.includes('/') ? files[0].path.split('/')[0] : 'Exchange folder';
      setWs(p.openWorkspace(name, files));
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const previewFile = async (list: FileList | null) => {
    setPreview(null); setPreviewError('');
    const files = await read(list).catch((e: Error) => { setPreviewError(e.message); return null; });
    if (!files?.[0]) return;
    try { setPreview((await loadPort()).previewReturn(files[0])); } catch (e) { setPreviewError((e as Error).message); }
  };
  const bind = (roomId: string, place: RegistryRoom) => {
    if (!registry) return;
    const r = bindRoom(project, roomId, registry, place);
    if ('error' in r) { setError(r.error); return; }
    setError('');
    commit((p) => { const again = bindRoom(p, roomId, registry, place); return 'error' in again ? p : again.project; });
  };

  const visits = useMemo(() => (ws?.returns ?? []).flatMap((r) => r.visits.map((v) => ({ v, file: r.file }))), [ws]);
  const focusLoc = focusRoom ? bound[focusRoom] : undefined;
  const forRoom = (v: Visit) => !focusLoc || [...v.measurements, ...v.utilities].some((m) => sameLocation(m.location, focusLoc));

  return (
    <details ref={ref} className="sheet-sec consult" id="consultation">
      <summary><h3>Consultation exchange <span className="muted">(preview)</span></h3></summary>
      <p className="hint">Reads the exchange folder Cabinet Studio Exchange keeps for this job (identity.json, Issued, Approved Returns). Nothing here changes that folder: approving a visit, issuing and changing room locations happen in Cabinet Studio Exchange on the Mac. The rooms’ locations are kept in this job’s file.</p>
      <div className="order-actions">
        <label className="file-btn">
          <input ref={folder} type="file" multiple hidden onChange={(e) => { void open(e.target.files); e.target.value = ''; }} />
          <span className="btn">{ws ? 'Open another exchange folder…' : 'Open the exchange folder…'}</span>
        </label>
        {busy && <span className="muted">{busy}</span>}
      </div>
      {error && <p className="warn-text" role="alert">{error}</p>}

      {ws && (
        <>
          {ws.problems.length > 0 && (
            <div className="warn-box" role="alert">
              <p><b>{ws.name} can’t be used as it is.</b> Open it in Cabinet Studio Exchange to recover it.</p>
              <ul>{ws.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          {otherProject && <p className="warn-text" role="alert">{ws.name} belongs to another design (exchange project {ws.projectID}). Open this job’s own exchange folder.</p>}

          <h4>Where things stand</h4>
          <ul className="consult-states">
            <li><b>Issued</b> {ws.issued.length ? `${ws.issued.length} revision${ws.issued.length === 1 ? '' : 's'}; current one ${when(ws.issued.find((r) => r.head)?.createdAt ?? ws.issued[ws.issued.length - 1].createdAt)}` : 'nothing yet'}</li>
            <li><b>Approved into the archive</b> {ws.returns.length ? `${ws.returns.length} return${ws.returns.length === 1 ? '' : 's'}, ${visits.length} visit${visits.length === 1 ? '' : 's'}` : 'none yet'}</li>
            <li><b>Previewed here</b> {preview ? (preview.status === 'duplicate' ? 'already approved' : 'not approved') : 'nothing'}</li>
          </ul>

          {registry && !otherProject && (
            <>
              <h4>Rooms and their exchange locations</h4>
              <table className="consult-rooms">
                <thead><tr><th>Room in this job</th><th>Exchange location</th><th></th></tr></thead>
                <tbody>
                  {tabs.map((t) => {
                    const b = bound[t.id];
                    const taken = Object.entries(bound).filter(([id]) => id !== t.id).map(([, x]) => x as Location);
                    const free = ws.locations.filter((r) => !r.retired && !taken.some((x) => sameLocation(x, r.location)));
                    const hint = !b ? suggestLocation(t.name, registry, taken) : undefined;
                    const picked = choice[t.id] ?? (hint ? JSON.stringify(hint.location) : '');
                    const mine = issues.filter((i) => 'roomId' in i && i.roomId === t.id);
                    const now = b && mine.some((i) => i.kind === 'retired') ? currentLocation(registry, b) : undefined;
                    return (
                      <tr key={t.id} className={focusRoom === t.id ? 'focus' : undefined}>
                        <td>{t.name}</td>
                        <td>
                          {b ? <span>{placeLabel(b)}</span> : (
                            <select aria-label={`Exchange location for ${t.name}`} value={picked} onChange={(e) => setChoice({ ...choice, [t.id]: e.target.value })}>
                              <option value="">Not bound</option>
                              {free.map((r) => <option key={JSON.stringify(r.location)} value={JSON.stringify(r.location)}>{placeLabel(r)}{hint && sameLocation(hint.location, r.location) ? ' (same name)' : ''}</option>)}
                            </select>
                          )}
                          {mine.map((i) => <div key={i.kind} className="warn-text">{i.message}</div>)}
                        </td>
                        <td>
                          {b ? <>
                            {mine.some((i) => i.kind === 'renamed') && <button className="mini" onClick={() => commit((p) => refreshNames(p, registry))}>Use the new names</button>}
                            {now && <button className="mini" onClick={() => bind(t.id, now)}>Use its current location</button>}
                            <button className="mini" onClick={() => commit((p) => unbindRoom(p, t.id))}>Unbind</button>
                          </> : (
                            <button className="mini" disabled={!picked} onClick={() => { const r = free.find((x) => JSON.stringify(x.location) === picked); if (r) bind(t.id, r); }}>Bind</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {issues.filter((i) => i.kind === 'project' || i.kind === 'registry' || i.kind === 'orphan').map((i) => <p key={i.message} className="warn-text">{i.message}{'roomId' in i && <> <button className="mini" onClick={() => commit((p) => unbindRoom(p, i.roomId))}>Remove</button></>}</p>)}
              <p className="hint">Binding is by the exchange’s IDs, never by name: a name match is only offered. Locations are added, renamed and moved in Cabinet Studio Exchange.</p>

              <h4>Issued revisions</h4>
              <table className="consult-issued">
                <thead><tr><th>Issued</th><th>Revision</th><th>Documents</th><th>Rooms</th></tr></thead>
                <tbody>
                  {[...ws.issued].reverse().map((r) => (
                    <tr key={r.revisionID}><td>{when(r.createdAt)}{r.head && <span className="tag">current</span>}</td><td title={`Fingerprint ${r.fingerprint}`}><code>{short(r.revisionID)}</code></td><td>{r.documents.map((d) => d.title ?? d.role).join(', ') || '—'}</td><td>{r.rooms}</td></tr>
                  ))}
                </tbody>
              </table>

              <h4>Site visits{focusLoc && <> for {tabs.find((t) => t.id === focusRoom)?.name} <button className="mini" onClick={clearRoom}>Show all</button></>}</h4>
              {focusRoom && !focusLoc && <p className="hint">{tabs.find((t) => t.id === focusRoom)?.name ?? 'This room'} isn’t bound to an exchange location yet, so every visit is shown.</p>}
              {!visits.length && <p className="muted">No approved visits yet.</p>}
              {visits.filter(({ v }) => forRoom(v)).map(({ v, file }) => <VisitCard key={v.revisionID} v={v} file={file} placeName={placeName} roomName={roomName} focus={focusLoc} />)}

              <h4>Preview a return</h4>
              <p className="hint">Check a visit return (.csx) from the iPad against this folder before approving it in Cabinet Studio Exchange.</p>
              <label className="file-btn">
                <input type="file" accept=".csx" hidden onChange={(e) => { void previewFile(e.target.files); e.target.value = ''; }} />
                <span className="btn">Choose a return…</span>
              </label>
              {previewError && <p className="warn-text" role="alert">Not accepted: {previewError}</p>}
              {preview && (
                <div className="consult-preview" role="status">
                  <p><b>{preview.file}</b>: {preview.status === 'duplicate' ? 'already approved into the archive (nothing new).' : `not approved yet: ${preview.additions.visits} new visit${preview.additions.visits === 1 ? '' : 's'}, ${preview.additions.scans} scan${preview.additions.scans === 1 ? '' : 's'}, ${preview.additions.assets} attachment${preview.additions.assets === 1 ? '' : 's'}. Approve it in Cabinet Studio Exchange.`} Recorded against revision <code>{short(preview.issuedRevisionID)}</code>.</p>
                  {preview.visitRecords.map((v) => <VisitCard key={v.revisionID} v={v} file={preview.file} placeName={placeName} roomName={roomName} focus={undefined} />)}
                </div>
              )}
            </>
          )}
        </>
      )}
    </details>
  );
}

function VisitCard({ v, file, placeName, roomName, focus }: { v: Visit; file: string; placeName: (l: Location) => string; roomName: (l: Location) => string | undefined; focus?: Location }) {
  const where = (l: Location) => { const r = roomName(l); return r ? `${r} (${placeName(l)})` : placeName(l); };
  const ms = v.measurements.filter((m) => !focus || sameLocation(m.location, focus));
  const us = v.utilities.filter((u) => !focus || sameLocation(u.location, focus));
  return (
    <div className="consult-visit">
      <p><b>{when(v.visitedAt)}</b> <span className="muted">· {file}</span></p>
      {v.discussion && <p>{v.discussion}</p>}
      {v.decisions && <p><span className="muted">Decided:</span> {v.decisions}</p>}
      {ms.length > 0 && (
        <table className="meas">
          <thead><tr><th>Measured</th><th>Size</th><th>How</th><th>Where</th></tr></thead>
          <tbody>{ms.map((m) => <tr key={String(m.id)}><td>{String(m.label)}</td><td>{String(m.value)} {String(m.unit)}</td><td>{provenance[String(m.provenance)] ?? String(m.provenance)}</td><td>{where(m.location)}</td></tr>)}</tbody>
        </table>
      )}
      {us.length > 0 && <ul>{us.map((u) => <li key={String(u.id)}>{String(u.kind)}: {String(u.description)} <span className="muted">({where(u.location)})</span></li>)}</ul>}
      {(v.followUps as { id: string; action: string; owner?: string; completed: boolean }[]).length > 0 && <ul>{(v.followUps as { id: string; action: string; owner?: string; completed: boolean }[]).map((f) => <li key={f.id}>{f.completed ? 'Done: ' : 'To do: '}{f.action}{f.owner ? ` (${f.owner})` : ''}</li>)}</ul>}
    </div>
  );
}
