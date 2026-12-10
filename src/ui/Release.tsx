import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { writeFile } from '../dropbox';
import { ordersDoc } from '../model/client';
import { designFingerprint } from '../model/revisions';
import { altRef } from '../model/alternatives';
import { logActivity } from '../model/dashboard';
import { checkKindName, drawingApproval, recordClientApproval, releasedChanged, releaseOf, releaseStatus, toleranceFor, TOLERANCE, type CheckKind, type ReleaseState } from '../model/release';
import { fmt } from '../units';
import { Field, LengthInput } from './fields';
import { HeldBack, useBlocks } from './Checks';

export function useRelease() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const r = releaseOf(project);
  const blocks = useBlocks('orders');
  const status = useMemo(() => releaseStatus(project, blocks.length), [project, blocks.length]);
  const set = (patch: Partial<ReleaseState>) => commit((p) => ({ ...p, release: { ...releaseOf(p), ...patch } }));
  return { r, status, set, blocks };
}

const diff = (m: number, d: number) => `${m > d ? '+' : '−'}${fmt(Math.abs(m - d))}`;
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

/** Deposit and field check that have to be done before anything is ordered. */
export function ReleasePanel() {
  const { r, status, set, blocks } = useRelease();
  const dep = status.depositInfo;
  const kinds = [...new Set(status.checks.map((c) => c.kind))] as CheckKind[];
  const setTol = (k: CheckKind, v: number | null) => {
    const t = { ...r.tolerances };
    if (v == null || Math.abs(v - TOLERANCE) < 1e-9) delete t[k]; else t[k] = v;
    set({ tolerances: Object.keys(t).length ? t : undefined });
  };
  return (
    <div className={`release ${status.ready ? 'is-ready' : ''}`}>
      <div className="pgroup-head">
        <span>Ready to order?</span>
        <span className={status.ready ? 'ok' : 'warn'} style={{ margin: 0 }}>{status.ready ? 'Yes, cleared to order' : `Waiting on ${status.waiting.join(', ')}`}</span>
      </div>
      {dep.received && dep.received.from !== 'entered' ? (
        <p className="hint">Deposit of {money(dep.received.amount)} {dep.received.from === 'portal' ? 'paid through the client’s page' : `recorded on the contract${dep.received.on ? `, ${dep.received.on}` : ''}`}.{dep.expected != null && dep.received.amount < dep.expected - 0.5 ? ` The job calls for ${money(dep.expected)}.` : ''}</p>
      ) : (
        <>
          <div className="grid2">
            <Field label="Deposit received" htmlFor="rel-date">
              <input id="rel-date" type="date" value={r.depositDate} onChange={(e) => set({ depositDate: e.target.value })} />
            </Field>
            <Field label="Amount ($)" htmlFor="rel-amt">
              <input id="rel-amt" inputMode="decimal" placeholder={dep.expected != null ? String(dep.expected) : ''} value={r.depositAmount || ''} onChange={(e) => set({ depositAmount: parseFloat(e.target.value) || 0 })} />
            </Field>
          </div>
          {dep.expected != null && <p className="hint">The job calls for a {money(dep.expected)} deposit; the amount has to cover it.</p>}
        </>
      )}
      <HeldBack blocks={blocks} what="Orders are" />
      <ReleaseRecord />
      {status.checks.length > 0 && (
        <>
          <p className="hint">Check these on site before ordering. Anything off by more than its tolerance is flagged. Fix the design, or mark it OK if it doesn’t change the order. An OK stops counting if the measurement or the design changes again.</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Measure</th><th className="num">Design</th><th className="num">On site</th><th /></tr>
              </thead>
              <tbody>
                {status.checks.map((c) => (
                  <tr key={c.id} className={`check-${c.status}`}>
                    <td>{c.label}<div className="muted check-hint">{c.hint}</div></td>
                    <td className="num">{fmt(c.design)}</td>
                    <td className="num">
                      <LengthInput
                        id={`rel-${c.id}`}
                        label={`${c.label}, measured on site`}
                        value={c.measured ?? null}
                        allowAuto
                        placeholder="—"
                        onChange={(v) => {
                          const measured = { ...r.measured };
                          if (v == null) delete measured[c.id]; else measured[c.id] = v;
                          set({ measured, accepted: { ...r.accepted, [c.id]: false } });
                        }}
                      />
                    </td>
                    <td>
                      {c.status === 'ok' && <span className="ok" style={{ margin: 0 }}>✓</span>}
                      {(c.status === 'off' || c.status === 'accepted') && (
                        <label className="accept" title="The difference doesn’t change any order sizes">
                          <span className="warn" style={{ margin: 0 }}>{diff(c.measured!, c.design)}</span>{' '}
                          <input type="checkbox" checked={c.status === 'accepted'} onChange={(e) => set({ accepted: { ...r.accepted, [c.id]: e.target.checked ? { measured: c.measured!, design: c.design, at: Date.now() } : false } })} /> OK
                          {c.legacy ? <div className="warn check-hint">Marked OK before OKs kept their numbers: tick again to confirm it against these</div> : c.lapsed && <div className="warn check-hint">Changed since it was marked OK</div>}
                        </label>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary className="hint">Tolerances</summary>
            <div className="grid2">
              {kinds.map((k) => (
                <Field key={k} label={checkKindName[k]} htmlFor={`rel-tol-${k}`}>
                  <LengthInput id={`rel-tol-${k}`} value={toleranceFor({ kind: k }, r)} onChange={(v) => setTol(k, v)} />
                </Field>
              ))}
              {kinds.includes('opening') && (
                <Field label="Opening smaller than drawn" htmlFor="rel-tol-under">
                  <LengthInput id="rel-tol-under" value={r.openingUnder ?? toleranceFor({ kind: 'opening' }, r)} onChange={(v) => set({ openingUnder: v == null || Math.abs(v - toleranceFor({ kind: 'opening' }, r)) < 1e-9 ? undefined : v })} />
                </Field>
              )}
            </div>
            <p className="hint">1/8" for everything unless set here. An appliance opening that comes in small is usually worse than one that comes in big.</p>
          </details>
        </>
      )}
    </div>
  );
}

/** The client's approval of this revision: from their page, or recorded here when they approved on paper or in person. */
function ClientApproval() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const a = drawingApproval(project);
  const [by, setBy] = useState('');
  const [how, setHow] = useState<'on paper' | 'in person'>('on paper');
  const [doc, setDoc] = useState('');
  if (a.ok && !a.needed) return null;
  if (a.ok) return <p className="hint">Client approval: {a.by}.</p>;
  // Tied to the revision and to the drawing set on the client's page now; kept in the history as well
  const record = () => commit((p) => { const n = recordClientApproval(p, { at: Date.now(), by, how, document: doc }); const m = n.release!.clientApproval!; return logActivity(n, 'release', `Client approval recorded (${how}, ${m.by}, ${m.drawingVersion !== undefined ? `drawing set version ${m.drawingVersion}` : 'no drawing set published'}, revision ${m.fingerprint.slice(0, 8)})`); });
  return (
    <div className="warn">
      <p style={{ margin: 0 }}>Waiting on {a.problem}. Building starts from what the client approved.</p>
      <div className="order-actions">
        <input aria-label="Approved by" placeholder="Approved by (name)" value={by} onChange={(e) => setBy(e.target.value)} />
        <input aria-label="Document approved" placeholder="What they approved (e.g. signed drawing set)" value={doc} onChange={(e) => setDoc(e.target.value)} />
        <select aria-label="How" value={how} onChange={(e) => setHow(e.target.value as 'on paper' | 'in person')}><option>on paper</option><option>in person</option></select>
        <button disabled={!by.trim()} onClick={record}>They approved this revision {how}</button>
      </div>
    </div>
  );
}

/**
 * Release to production: keeps the design's fingerprint, and saves a frozen copy of the design and the
 * orders into a dated Released folder in the client's Dropbox folder, so what was built from stays put
 * whatever changes later.
 */
function ReleaseRecord() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const blocks = useBlocks('orders');
  const status = useMemo(() => releaseStatus(project, blocks.length), [project, blocks.length]);
  const rel = releaseOf(project).released;
  const changed = releasedChanged(project);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  // Ready apart from the release itself
  const others = status.waiting.filter((w) => !w.startsWith('releasing again'));
  const release = async () => {
    setBusy('Saving the released copy…'); setMsg('');
    const at = Date.now();
    const d = new Date(at);
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const fingerprint = designFingerprint(project);
    let folder: string | undefined;
    try {
      if (project.dropbox?.path) {
        folder = `${project.dropbox.path}/Released ${stamp}`;
        await writeFile(folder, 'Cabinet Studio design.json', JSON.stringify(project));
        await writeFile(folder, 'Orders.md', ordersDoc(project));
        await writeFile(folder, 'Release.md', [`# Released to production ${d.toLocaleString('en-US')}`, '', `Design fingerprint: ${fingerprint}`, '', ...(drawingApproval(project).by ? [`Client approval: ${drawingApproval(project).by}`, ''] : []), 'The design and orders as they were released. Later changes to the job don’t touch this folder.', ''].join('\n'));
      }
      const appr = drawingApproval(project);
      commit((p) => logActivity({ ...p, release: { ...releaseOf(p), released: { at, fingerprint, ...altRef(project), ...(folder ? { folder } : {}), ...(appr.by ? { approval: appr.by } : {}) } } }, 'release', `Released to production${project.alts?.length ? ` (${project.altName ?? 'Design A'})` : ''}`));
      setMsg(folder ? `Released. A frozen copy is in ${folder}.` : 'Released. Open the job from Clients to keep a frozen copy in its Dropbox folder next time.');
    } catch (e) {
      setMsg(`Not released: ${(e as Error).message}`);
    } finally { setBusy(''); }
  };
  return (
    <div className="release-record">
      <ClientApproval />
      {rel && <p className={changed ? 'warn' : 'hint'}>Released {new Date(rel.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}{rel.altName ? ` (${rel.altName})` : ''}{rel.folder ? ` (copy in ${rel.folder})` : ''}.{changed ? ' The design has changed since: release it again before ordering from it.' : ''}</p>}
      {(!rel || changed) && (
        <div className="order-actions">
          <button disabled={!!busy || others.length > 0} onClick={release}>{rel ? 'Release again' : 'Release to production'}</button>
          {others.length > 0 && <span className="locked-note">Once the deposit, measurements, design problems and the client’s approval are cleared.</span>}
          {busy && <span className="hint">{busy}</span>}
        </div>
      )}
      {msg && <p className="hint">{msg}</p>}
    </div>
  );
}
