// The client's page as a showroom, from Cabinet Studio: send the job's decisions as choices for the
// client to make (with what each does to the price and the deadline), the timeline's milestones, the
// care and warranty notes (shown once signed), and the design alternatives priced side by side. What
// the client approves or chooses comes back with the page's status.
import { useState } from 'react';
import { useStore } from '../store';
import { publishSelections, updateProjectInfo, type JobStatus } from '../portal';
import { altTabs } from '../model/alternatives';
import { presentationData, newPlan } from '../model/presentation';
import { DEFAULT_CARE, DEFAULT_WARRANTY } from '../model/showroomText';

export function PortalShowroom({ st, busy, run, keep }: { st: JobStatus; busy: boolean; run: (label: string, fn: () => Promise<void>) => void; keep: (s: JobStatus) => void }) {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const info = project.showroom ?? {};
  const put = (patch: Partial<NonNullable<typeof project.showroom>>) => commit((p) => ({ ...p, showroom: { ...(p.showroom ?? {}), ...patch } }));
  const decisions = project.decisions ?? [];
  const [open, setOpen] = useState(false);
  const approvals = st.drawing_approvals ?? [];
  const sendChoices = () => run('Sending the choices…', async () => {
    keep(await publishSelections(st.job_id, decisions.map((d) => ({ id: d.id, title: d.title, required: d.required, ...(d.deadline ? { deadline: d.deadline } : {}), ...(d.affects?.length ? { affects: d.affects } : {}), options: d.options.map((o) => ({ id: o.id, label: o.label, price_delta: o.priceDelta, ...(o.note ? { note: o.note } : {}) })) }))));
  });
  const sendInfo = () => run('Updating the client’s page…', async () => {
    const alts = altTabs(project).length > 1 ? presentationData(project, newPlan(project)).alternatives.map((a) => ({ id: a.id, name: a.name, total: a.price, highlights: [a.compare.Finish, a.compare.Doors, a.compare.Hardware].filter(Boolean).map((x) => x.split(' (')[0]), current: a.id === (project.altId ?? 'alt-1') })) : [];
    keep(await updateProjectInfo(st.job_id, { milestones: info.milestones ?? [], care: info.care ?? DEFAULT_CARE, warranty: info.warranty ?? DEFAULT_WARRANTY, alternatives: alts }));
  });
  const ms = info.milestones ?? [];
  return (
    <section className="sheet-sec">
      <h3>The client’s page: choices, timeline, care</h3>
      {approvals.length > 0 && <p className="ok">{approvals.map((a) => `Drawings version ${a.version}${a.altName ? ` (${a.altName})` : ''} approved by ${a.name}, ${new Date(a.at).toLocaleDateString()}`).join('; ')}.</p>}
      {(st.outstanding ?? []).length > 0 && <p className="hint">Waiting on the client: {(st.outstanding ?? []).join('; ')}.</p>}
      {(st.decisions_made ?? []).some((d) => d.awaitingChangeOrder) && <p className="warn">A choice the client made changes the signed price: publish a change order for it (below).</p>}
      <div className="order-actions">
        <button disabled={busy || !decisions.length} onClick={sendChoices} title={decisions.length ? '' : 'Add decisions on the Clients page first'}>Send {decisions.length} choice{decisions.length === 1 ? '' : 's'} to the page</button>
        <button disabled={busy} onClick={sendInfo}>Send the timeline, care and warranty{altTabs(project).length > 1 ? ', and the designs priced' : ''}</button>
        <button className="mini" onClick={() => setOpen(!open)}>{open ? 'Done' : 'Edit them'}</button>
      </div>
      {open && (
        <div className="showroom-edit">
          <h4>Timeline</h4>
          {ms.map((m, i) => (
            <div key={i} className="grid3">
              <input aria-label="Milestone" value={m.label} onChange={(e) => put({ milestones: ms.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <input aria-label="Date" type="date" value={m.date ?? ''} onChange={(e) => put({ milestones: ms.map((x, j) => (j === i ? { ...x, date: e.target.value || undefined } : x)) })} />
              <label><input type="checkbox" checked={!!m.done} onChange={(e) => put({ milestones: ms.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)) })} /> Done <button className="mini" onClick={() => put({ milestones: ms.filter((_, j) => j !== i) })}>×</button></label>
            </div>
          ))}
          <div className="order-actions">{['Final measure', 'Shop drawings approved', 'Cabinets in production', 'Delivery and installation', 'Finishing', 'Walk-through'].filter((l) => !ms.some((m) => m.label === l)).map((l) => <button key={l} className="mini" onClick={() => put({ milestones: [...ms, { label: l }] })}>+ {l}</button>)}</div>
          <h4>Care</h4>
          <textarea rows={6} value={info.care ?? DEFAULT_CARE} onChange={(e) => put({ care: e.target.value })} />
          <h4>Warranty</h4>
          <textarea rows={6} value={info.warranty ?? DEFAULT_WARRANTY} onChange={(e) => put({ warranty: e.target.value })} />
          <p className="hint">These are starting points: check them against your terms before sending. The client sees care and warranty once they’ve signed.</p>
        </div>
      )}
    </section>
  );
}
