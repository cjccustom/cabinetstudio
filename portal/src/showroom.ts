// The client's project page as a showroom and a record: formal approvals of a drawing set (the
// version, the design alternative and revision fingerprint it was made from, who, when, from where),
// selections to make by a date (each option with what it does to the price; on a signed job, a
// price change waits for a written change order before it counts), the alternatives priced side by
// side, what the client still has to do, the project's timeline, and how to care for the work and
// its warranty. Everything here is the job's own: a token only ever reaches its own job.
import type { Job } from './store';

export interface DesignRef { fingerprint?: string; altId?: string; altName?: string }
export interface Approval { kind: 'drawings'; version: number; design?: DesignRef; name: string; at: number; ip: string; ua: string }
export interface SelectionOption { id: string; label: string; priceDelta: number; note?: string }
export interface Selection {
  id: string; title: string; options: SelectionOption[]; required: boolean; deadline?: string; affects?: string[];
  /** The client's choice: who, when, from where; on a signed job with a price change, it waits for a change order. */
  chosen?: { optionId: string; by: string; at: number; ip: string; awaitingChangeOrder?: boolean };
}
export interface AltCard { id: string; name: string; total: number; highlights: string[]; current?: boolean }
export interface ProjectInfo { milestones?: { label: string; date?: string; done?: boolean }[]; care?: string; warranty?: string; alternatives?: AltCard[] }

/** The approvals a job holds, its selections, its extra info (kept on the job). */
export type Showroom = { approvals?: Approval[]; selections?: Selection[]; info?: ProjectInfo; drawingsDesign?: DesignRef; proposalDesign?: DesignRef };
export const sr = (j: Job) => j as Job & Showroom;

const invLabel = (k: 'deposit' | 'final' | 'change') => (k === 'deposit' ? 'the deposit' : k === 'final' ? 'the final payment' : 'a change order');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (v: number) => `$${Math.round(Math.abs(v)).toLocaleString('en-US')}`;
const dateText = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Record a formal approval of the drawing set now published (only that version, only once). */
export function approveDrawings(j: Job, a: { version: number; name: string; ip: string; ua: string; at?: number }): { ok: boolean; why?: string } {
  const s = sr(j);
  if (!j.drawings) return { ok: false, why: 'There’s no drawing set to approve yet.' };
  if (a.version !== j.drawings.version) return { ok: false, why: 'A newer drawing set has been published since this page was opened: look over the latest version.' };
  if (!a.name.trim()) return { ok: false, why: 'Type your name to approve.' };
  if ((s.approvals ?? []).some((x) => x.kind === 'drawings' && x.version === a.version)) return { ok: true };
  s.approvals = [...(s.approvals ?? []), { kind: 'drawings', version: a.version, ...(s.drawingsDesign ? { design: s.drawingsDesign } : {}), name: a.name.trim().slice(0, 80), at: a.at ?? Date.now(), ip: a.ip, ua: a.ua.slice(0, 200) }];
  return { ok: true };
}

/** Record a selection. On a signed job, a choice that changes the price waits for a written change order. */
export function choose(j: Job, a: { selectionId: string; optionId: string; name: string; ip: string; at?: number }): { ok: boolean; why?: string; awaitingChangeOrder?: boolean } {
  const s = sr(j);
  const sel = (s.selections ?? []).find((x) => x.id === a.selectionId);
  const opt = sel?.options.find((o) => o.id === a.optionId);
  if (!sel || !opt) return { ok: false, why: 'That choice isn’t on this project.' };
  if (sel.chosen && sel.chosen.optionId === a.optionId) return { ok: true, awaitingChangeOrder: sel.chosen.awaitingChangeOrder };
  const signed = !!j.signature && !j.cancelled;
  const awaiting = signed && opt.priceDelta !== 0;
  sel.chosen = { optionId: opt.id, by: a.name.trim().slice(0, 80) || 'Client', at: a.at ?? Date.now(), ip: a.ip, ...(awaiting ? { awaitingChangeOrder: true } : {}) };
  return { ok: true, awaitingChangeOrder: awaiting };
}

/** What the client still has to do, soonest first. */
export function outstanding(j: Job, today = new Date().toISOString().slice(0, 10)): { text: string; href: string; due?: string; late?: boolean }[] {
  const s = sr(j);
  const out: { text: string; href: string; due?: string; late?: boolean }[] = [];
  if (j.proposal?.version && !j.signature && !j.cancelled) out.push({ text: 'Review and sign the proposal', href: '#signing' });
  for (const inv of (j.invoices ?? []).filter((i) => i.balance > 0.005)) out.push({ text: `Pay ${invLabel(inv.kind)}: ${money(inv.balance)}`, href: inv.link || '#signing' });
  if (j.drawings && j.signature && !(s.approvals ?? []).some((a) => a.kind === 'drawings' && a.version === j.drawings!.version)) out.push({ text: `Approve the drawings (version ${j.drawings.version})`, href: 'drawings#approve' });
  for (const c of (j.changeOrders ?? []).filter((c) => !c.signature && !c.declined && !c.voided)) out.push({ text: `Review change order ${c.number ?? ''}: ${c.title}`.replace('  ', ' '), href: `change/${c.id}` });
  for (const x of (s.selections ?? []).filter((x) => x.required && !x.chosen)) out.push({ text: `Choose: ${x.title}`, href: `#sel-${x.id}`, ...(x.deadline ? { due: x.deadline, late: x.deadline < today } : {}) });
  return out.sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
}

/** The project's timeline: what happened and what's planned, in order. */
export function timeline(j: Job): { at: string; text: string; done: boolean }[] {
  const s = sr(j);
  const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
  const ev: { at: string; text: string; done: boolean }[] = [];
  if (j.proposal?.publishedAt) ev.push({ at: ymd(j.proposal.publishedAt), text: `Proposal ${j.proposal.version > 1 ? `version ${j.proposal.version} ` : ''}sent`, done: true });
  if (j.signature) ev.push({ at: ymd(j.signature.at), text: `Agreement signed by ${j.signature.name}`, done: true });
  for (const i of j.invoices ?? []) { if (i.createdAt) ev.push({ at: ymd(i.createdAt), text: `Invoice for ${invLabel(i.kind)}`, done: true }); for (const p of i.payments ?? []) ev.push({ at: ymd(p.at), text: `Payment received for ${invLabel(i.kind)}`, done: true }); }
  if (j.drawings) ev.push({ at: ymd(j.drawings.publishedAt), text: `Drawings version ${j.drawings.version} shared`, done: true });
  for (const a of s.approvals ?? []) ev.push({ at: ymd(a.at), text: `Drawings version ${a.version} approved by ${a.name}`, done: true });
  for (const c of j.changeOrders ?? []) if (c.signature) ev.push({ at: ymd(c.signature.at), text: `Change order ${c.number ?? ''} approved`.replace('  ', ' '), done: true });
  for (const x of s.selections ?? []) if (x.chosen) ev.push({ at: ymd(x.chosen.at), text: `Chose ${x.options.find((o) => o.id === x.chosen!.optionId)?.label ?? ''} for ${x.title}`, done: true });
  for (const m of s.info?.milestones ?? []) if (m.date || m.done) ev.push({ at: m.date ?? '', text: m.label, done: !!m.done });
  return ev.sort((a, b) => (a.at || '9').localeCompare(b.at || '9'));
}

/** The showroom's sections on the project page. */
export function showroomHtml(j: Job, base: string, today = new Date().toISOString().slice(0, 10)): string {
  const s = sr(j);
  const todo = outstanding(j, today);
  const parts: string[] = [];
  if (todo.length) parts.push(`<section class="card" id="todo"><h2>What’s next for you</h2><ul class="todo">${todo.map((t) => `<li${t.late ? ' class="late"' : ''}><a href="${t.href.startsWith('#') || t.href.startsWith('http') ? t.href : `${base}/${t.href}`}">${esc(t.text)}</a>${t.due ? ` <span class="muted">by ${esc(dateText(t.due))}${t.late ? ' (past due)' : ''}</span>` : ''}</li>`).join('')}</ul></section>`);
  const alts = s.info?.alternatives ?? [];
  if (alts.length > 1) parts.push(`<section class="card"><h2>The designs we priced</h2><div class="alts">${alts.map((a) => `<div class="alt${a.current ? ' cur' : ''}"><h3>${esc(a.name)}${a.current ? ' <span class="muted">(this proposal)</span>' : ''}</h3><p class="big">${money(a.total)}</p><ul>${a.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>`).join('')}</div><p class="muted">Prefer another design? Say so below and we’ll send you that proposal to sign.</p></section>`);
  const sels = s.selections ?? [];
  if (sels.length) parts.push(`<section class="card"><h2>Choices to make</h2>${sels.map((x) => {
    const ch = x.chosen ? x.options.find((o) => o.id === x.chosen!.optionId) : undefined;
    const signed = !!j.signature && !j.cancelled;
    return `<form class="sel" id="sel-${esc(x.id)}" method="post" action="${base}/select"><input type="hidden" name="selection" value="${esc(x.id)}"><h3>${esc(x.title)}${x.deadline ? ` <span class="muted">by ${esc(dateText(x.deadline))}</span>` : ''}</h3>
${x.options.map((o) => `<label class="chk"><input type="radio" name="option" value="${esc(o.id)}"${ch?.id === o.id ? ' checked' : ''} required> <span>${esc(o.label)}${o.priceDelta ? ` <b>${o.priceDelta > 0 ? 'adds' : 'saves'} ${money(o.priceDelta)}</b>` : ' <span class="muted">no change in price</span>'}${o.note ? `<br><span class="muted">${esc(o.note)}</span>` : ''}</span></label>`).join('')}
${ch ? `<p class="ok">Chosen: ${esc(ch.label)}, by ${esc(x.chosen!.by)}${x.chosen!.awaitingChangeOrder ? '. Because it changes the price of your signed agreement, we’ll send a change order for you to approve; it isn’t final until then.' : '.'}</p>` : ''}
${signed && x.options.some((o) => o.priceDelta) ? '<p class="muted">On a signed agreement, a choice that changes the price takes effect once you approve the change order we send for it.</p>' : ''}
<p class="row"><input type="text" name="name" placeholder="Your name" autocomplete="name" required> <button class="btn">${ch ? 'Change my choice' : 'Save my choice'}</button></p></form>`;
  }).join('')}</section>`);
  const tl = timeline(j);
  if (tl.length) parts.push(`<section class="card"><h2>Timeline</h2><ol class="tl">${tl.map((e) => `<li class="${e.done ? 'done' : 'next'}"><span class="muted">${e.at ? esc(dateText(e.at)) : 'to be scheduled'}</span> ${esc(e.text)}</li>`).join('')}</ol></section>`);
  if (j.signature && (s.info?.care || s.info?.warranty)) parts.push(`<section class="card"><h2>Care and warranty</h2>${s.info?.care ? `<details><summary>Caring for your cabinetry</summary>${paras(s.info.care)}</details>` : ''}${s.info?.warranty ? `<details><summary>Warranty</summary>${paras(s.info.warranty)}</details>` : ''}</section>`);
  return parts.join('\n');
}
const paras = (t: string) => t.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

/** The approval card on the drawings page. */
export function approveCard(j: Job, base: string, flash = ''): string {
  const s = sr(j);
  if (!j.drawings || !j.signature || j.cancelled) return '';
  const done = (s.approvals ?? []).find((a) => a.kind === 'drawings' && a.version === j.drawings!.version);
  const d = s.drawingsDesign;
  const what = `drawing set version ${j.drawings.version}${d?.altName ? `, design “${d.altName}”` : ''}${d?.fingerprint ? ` (revision ${d.fingerprint.slice(0, 8)})` : ''}`;
  if (done) return `<section class="card" id="approve"><h2>Approved</h2><p>You approved ${esc(what)} on ${esc(new Date(done.at).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }))} (${esc(done.name)}).</p></section>`;
  return `<section class="card" id="approve"><h2>Approve these drawings</h2>${flash ? `<p class="warn">${esc(flash)}</p>` : ''}<p>When everything looks right, approve the ${esc(what)}. Building starts from what you approve. Anything you’d like changed, note it below instead.</p>
<form method="post" action="${base}/approve"><input type="hidden" name="version" value="${j.drawings.version}">
<label class="chk"><input type="checkbox" name="agree" required> <span>I’ve reviewed these drawings and approve them as the design to build.</span></label>
<p class="row"><input type="text" name="name" placeholder="Your full name" autocomplete="name" required> <button class="btn">Approve version ${j.drawings.version}</button></p></form></section>`;
}

export const showroomCss = `.todo{margin:0;padding-left:20px}.todo li{margin:4px 0}.todo li.late a{color:#9a3412}
.alts{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.alt{border:1px solid #e3ddd2;border-radius:10px;padding:10px 12px}.alt.cur{border-color:#2b4a3c;box-shadow:0 0 0 1px #2b4a3c inset}.alt h3{margin:0 0 4px;font-size:16px}.alt .big{font-size:22px;font-weight:700;margin:2px 0 6px}.alt ul{margin:0;padding-left:18px;font-size:14px}
.sel{border-top:1px solid #eee;padding-top:10px;margin-top:10px}.sel h3{font-size:16px;margin:0 0 6px}.sel input[type=text]{max-width:220px}
.tl{list-style:none;margin:0;padding:0}.tl li{padding:6px 0 6px 16px;border-left:2px solid #2b4a3c;margin-left:4px}.tl li.next{border-left-style:dashed;color:#555}`;
