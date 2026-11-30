// The client's page as a showroom, from Cabinet Studio: send the job's decisions as choices for the
// client to make (with what each does to the price and the deadline), the timeline's milestones, the
// care and warranty notes (shown once signed), and the design alternatives priced side by side. What
// the client approves or chooses comes back with the page's status.
import { useState } from 'react';
import { useStore } from '../store';
import { publishChangeOrder, publishSelections, updateProjectInfo, type JobStatus } from '../portal';
import { activeAltId, clientAltIds } from '../model/alternatives';
import { customerFindings, findingsText } from '../model/customerSafe';
import { askConfirm } from './Confirm';
import { presentationData, newPlan, withoutAsides } from '../model/presentation';
import { careFor, DEFAULT_WARRANTY } from '../model/showroomText';

export function PortalShowroom({ st, busy, run, keep }: { st: JobStatus; busy: boolean; run: (label: string, fn: () => Promise<void>) => void; keep: (s: JobStatus) => void }) {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const info = project.showroom ?? {};
  const put = (patch: Partial<NonNullable<typeof project.showroom>>) => commit((p) => ({ ...p, showroom: { ...(p.showroom ?? {}), ...patch } }));
  const decisions = project.decisions ?? [];
  const [open, setOpen] = useState(false);
  const approvals = st.drawing_approvals ?? [];
  const checked = async (what: unknown) => { const f = customerFindings(JSON.stringify(what)); return !f.length || askConfirm(`This reads like something internal:\n${findingsText(f)}\n\nFix it, or send anyway if it’s meant for the client.`, 'Send anyway'); };
  // The designs priced: only alternatives cleared for the client (and the one this proposal prices)
  const shownAlts = [...new Set([...clientAltIds(project), activeAltId(project)])];
  const sendChoices = () => run('Sending the choices…', async () => {
    const list = decisions.map((d) => ({ id: d.id, title: d.title, required: d.required, ...(d.deadline ? { deadline: d.deadline } : {}), ...(d.affects?.length ? { affects: d.affects } : {}), options: d.options.map((o) => ({ id: o.id, label: o.label, price_delta: o.priceDelta, ...(o.note ? { note: o.note } : {}) })) }));
    if (!(await checked(list))) return;
    keep(await publishSelections(st.job_id, decisions.map((d) => ({ id: d.id, title: d.title, required: d.required, ...(d.deadline ? { deadline: d.deadline } : {}), ...(d.affects?.length ? { affects: d.affects } : {}), options: d.options.map((o) => ({ id: o.id, label: o.label, price_delta: o.priceDelta, ...(o.note ? { note: o.note } : {}) })) }))));
  });
  const sendInfo = () => run('Updating the client’s page…', async () => {
    const alts = shownAlts.length > 1 ? presentationData({ ...project, clientAlts: shownAlts }, newPlan(project)).alternatives.map((a) => ({ id: a.id, name: a.name, ref: a.ref, total: a.price, highlights: [a.compare.Finish, a.compare.Doors, a.compare.Hardware].filter(Boolean).map(withoutAsides), current: a.id === (project.altId ?? 'alt-1') })) : [];
    const payload = { milestones: info.milestones ?? [], care: info.care ?? careFor(project).care, care_for: careFor(project).heading, warranty: info.warranty ?? DEFAULT_WARRANTY, alternatives: alts };
    if (!(await checked(payload))) return;
    keep(await updateProjectInfo(st.job_id, payload));
  });
  const ms = info.milestones ?? [];
  // Choices waiting for a change order that hasn't been sent (or was declined or taken back)
  const rec = st.selections_reconciliation;
  const waiting = (st.decisions_made ?? []).filter((d) => d.state === 'awaiting-change-order' && (!d.changeOrder || rec?.selections.find((x) => x.id === d.id)?.problem));
  const problems = [...(rec?.selections ?? []).filter((x) => x.problem && !waiting.some((w) => w.id === x.id)).map((x) => `${x.title}: ${x.problem}`), ...(rec?.changeOrders ?? []).filter((c) => c.problem).map((c) => `change order ${c.number}: ${c.problem}`)];
  const money = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
  const makeChange = () => run('Making the change order…', async () => {
    const lines = waiting.map((d) => ({ label: `${decisions.find((x) => x.id === d.id)?.title ?? 'Choice'}: ${d.label ?? ''}${d.inForce ? ` (instead of ${d.inForce.label})` : ''}`, amount: (d.priceDelta ?? 0) - (d.inForce?.priceDelta ?? 0) }));
    keep(await publishChangeOrder(st.job_id, { title: waiting.length === 1 ? `Your choice: ${lines[0].label}` : 'Your choices', lines, billing: 'final', selections: waiting.map((d) => ({ id: d.id, option_id: d.optionId })) }));
  });
  return (
    <section className="sheet-sec">
      <h3>The client’s page: choices, timeline, care</h3>
      {approvals.length > 0 && <p className="ok">{approvals.map((a) => `Drawings version ${a.version}${a.altName ? ` (${a.altName})` : ''} approved by ${a.name}, ${new Date(a.at).toLocaleDateString()}`).join('; ')}.</p>}
      {(st.outstanding ?? []).length > 0 && <p className="hint">Waiting on the client: {(st.outstanding ?? []).join('; ')}.</p>}
      {(st.proposal_needs_update ?? []).length > 0 && <p className="warn">Since this proposal was published the client chose {(st.proposal_needs_update ?? []).map((x) => `${x.label} for ${x.title}`).join('; ')}. They can’t sign until you publish a proposal that includes {(st.proposal_needs_update ?? []).length === 1 ? 'it' : 'them'} (publish again: the choices are priced in).</p>}
      {waiting.length > 0 && (
        <div className="warn">
          <p style={{ margin: 0 }}>Waiting for a change order: {waiting.map((d) => `${decisions.find((x) => x.id === d.id)?.title ?? d.id}: ${d.label ?? ''}${d.inForce ? ` (signed: ${d.inForce.label})` : ''}`).join('; ')}. The signed agreement stands until the client approves one.</p>
          <button disabled={busy} onClick={makeChange}>Make the change order for {waiting.length === 1 ? 'it' : `these ${waiting.length}`} ({money(waiting.reduce((t, d) => t + (d.priceDelta ?? 0) - (d.inForce?.priceDelta ?? 0), 0))})</button>
        </div>
      )}
      {problems.length > 0 && <p className="warn">Choices and change orders that don’t add up: {problems.join('; ')}.</p>}
      <div className="order-actions">
        <button disabled={busy || !decisions.length} onClick={sendChoices} title={decisions.length ? '' : 'Add decisions on the Clients page first'}>Send {decisions.length} choice{decisions.length === 1 ? '' : 's'} to the page</button>
        <button disabled={busy} onClick={sendInfo}>Send the timeline, care and warranty{shownAlts.length > 1 ? `, and the ${shownAlts.length} designs cleared for the client` : ''}</button>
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
          <textarea rows={6} value={info.care ?? careFor(project).care} onChange={(e) => put({ care: e.target.value })} />
          <h4>Warranty</h4>
          <textarea rows={6} value={info.warranty ?? DEFAULT_WARRANTY} onChange={(e) => put({ warranty: e.target.value })} />
          <p className="hint">These are starting points: check them against your terms before sending. The client sees care and warranty once they’ve signed.</p>
        </div>
      )}
    </section>
  );
}
