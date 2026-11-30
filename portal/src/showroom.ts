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
/**
 * Where a choice stands:
 * - pending-proposal: made before signing; it counts once a proposal that includes it is signed
 * - in-agreement: in the signed proposal
 * - confirmed: made after signing, with no change to the price, on a choice not yet settled
 * - awaiting-change-order: changes the signed scope or price; nothing changes until its change order is approved
 * - in-change-order: approved by a signed change order
 */
export type ChoiceState = 'pending-proposal' | 'in-agreement' | 'confirmed' | 'awaiting-change-order' | 'in-change-order';
/** A choice, with the option exactly as it was shown (label, price, the options' version) when it was made. */
export interface Choice {
  optionId: string; label: string; priceDelta: number; rev: string; by: string; at: number; ip: string; state: ChoiceState;
  proposalVersion?: number; changeOrderId?: string; changeOrderNumber?: number;
  /** With a change order: the price of what was in force when it was made (the change order covers the difference). */
  baseDelta?: number;
  /** Replaced by a later choice, or set aside because the shop changed the options. */
  supersededAt?: number; why?: string;
}
export interface Selection {
  id: string; title: string; options: SelectionOption[]; required: boolean; deadline?: string; affects?: string[];
  /** The version of the title and options as shown: a choice made against another version is refused. */
  rev: string;
  /** The client's latest choice. */
  chosen?: Choice;
  /** What's in force on a signed job: in the agreement, or approved by a change order (or confirmed at no change in price). */
  settled?: Choice;
  /** Every earlier choice and every earlier value in force, oldest first: never removed. */
  history?: Choice[];
}
export interface AltCard { id: string; name: string; total: number; highlights: string[]; current?: boolean; /** The design's reference (from its revision fingerprint), as the presentation and proposal show it. */ ref?: string }
export interface ProjectInfo { milestones?: { label: string; date?: string; done?: boolean }[]; care?: string; warranty?: string; alternatives?: AltCard[]; /** What the care is for: "your cabinetry", "your furniture", "your cabinetry and furniture". */ careFor?: string }

/** The approvals a job holds, its selections, its extra info (kept on the job). */
export type Showroom = {
  approvals?: Approval[]; selections?: Selection[]; info?: ProjectInfo; drawingsDesign?: DesignRef; proposalDesign?: DesignRef;
  /** The choices the current proposal's price includes (selection id to option id), as Cabinet Studio sent them. */
  proposalChoices?: Record<string, string>;
  /** Selections the shop took off the page that had choices: kept as they were. */
  retiredSelections?: Selection[];
  /** Change orders' links to the choices they settle (change order id to selection id and option id). */
  coChoices?: Record<string, { id: string; optionId: string }[]>;
};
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

/** A short, stable version stamp for a selection's title and options (labels, prices, notes). */
export function selectionRev(x: { title: string; options: SelectionOption[] }): string {
  const t = JSON.stringify([x.title, x.options.map((o) => [o.id, o.label, o.priceDelta, o.note ?? ''])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const signedJob = (j: Job) => !!j.signature && !j.cancelled;

/**
 * Record a choice, against the exact version of the options shown (`rev`): a page opened before the shop
 * changed the options or prices is refused. Before signing, a choice waits for a proposal that includes it.
 * On a signed job, changing what's in force (in the agreement or approved by a change order) needs a change
 * order, even at no change in price; a first choice that doesn't change the price is confirmed.
 */
export function choose(j: Job, a: { selectionId: string; optionId: string; rev: string; name: string; ip: string; at?: number }): { ok: boolean; why?: string; awaitingChangeOrder?: boolean } {
  const s = sr(j);
  const sel = (s.selections ?? []).find((x) => x.id === a.selectionId);
  const opt = sel?.options.find((o) => o.id === a.optionId);
  if (!sel || !opt) return { ok: false, why: 'That choice isn’t on this project.' };
  if (j.cancelled) return { ok: false, why: 'This project was cancelled.' };
  if (a.rev !== sel.rev) return { ok: false, why: `The options for “${sel.title}” changed since this page was opened. Look them over again and choose.` };
  if (sel.chosen && sel.chosen.optionId === a.optionId) return { ok: true, awaitingChangeOrder: sel.chosen.state === 'awaiting-change-order' };
  const at = a.at ?? Date.now();
  const snap = { optionId: opt.id, label: opt.label, priceDelta: opt.priceDelta, rev: sel.rev, by: a.name.trim().slice(0, 80) || 'Client', at, ip: a.ip };
  let state: ChoiceState;
  if (!signedJob(j)) state = 'pending-proposal';
  else if (sel.settled) state = sel.settled.optionId === opt.id ? sel.settled.state : 'awaiting-change-order';
  else state = opt.priceDelta === 0 ? 'confirmed' : 'awaiting-change-order';
  if (sel.chosen) sel.history = [...(sel.history ?? []), { ...sel.chosen, supersededAt: at, why: 'chose again' }];
  // Back to what's in force: it is the value in force (no change order needed); otherwise a new choice
  sel.chosen = state === 'awaiting-change-order' || !sel.settled || sel.settled.optionId !== opt.id ? { ...snap, state } : { ...sel.settled };
  if (state === 'confirmed') sel.settled = sel.chosen;
  return { ok: true, awaitingChangeOrder: state === 'awaiting-change-order' };
}

/** The price change a choice makes against what's in force (or the design as quoted, if nothing is). */
export const choiceDelta = (x: Selection) => (x.chosen ? x.chosen.priceDelta - (x.settled?.priceDelta ?? 0) : 0);

/**
 * Put up (or update) the selections. A choice stays while its option is still offered exactly as it was
 * chosen (label and price); otherwise it's set aside in the history and the client chooses again. What's
 * in force on a signed job never changes here. Selections taken off the page that had choices are kept.
 */
export function putSelections(j: Job, incoming: Omit<Selection, 'rev' | 'chosen' | 'settled' | 'history'>[], at = Date.now()) {
  const s = sr(j);
  const old = new Map((s.selections ?? []).map((x) => [x.id, x]));
  s.selections = incoming.map((x) => {
    const prev = old.get(x.id);
    const sel: Selection = { ...x, rev: selectionRev(x), ...(prev?.settled ? { settled: prev.settled } : {}), ...(prev?.history?.length ? { history: prev.history } : {}) };
    const c = prev?.chosen;
    if (c) {
      const o = x.options.find((o) => o.id === c.optionId);
      if (o && o.label === c.label && o.priceDelta === c.priceDelta) sel.chosen = c;
      else {
        sel.history = [...(sel.history ?? []), { ...c, supersededAt: at, why: o ? 'the shop changed this option' : 'the shop took this option off' }];
        // What's in force stays (as it was agreed, at its price then); otherwise the client chooses again
        if (sel.settled) sel.chosen = sel.settled;
      }
    }
    return sel;
  });
  const kept = new Set(incoming.map((x) => x.id));
  const retired = (Array.from(old.values())).filter((x) => !kept.has(x.id) && (x.chosen || x.settled || x.history?.length));
  if (retired.length) s.retiredSelections = [...(s.retiredSelections ?? []).filter((r) => !retired.some((x) => x.id === r.id)), ...retired];
}

/**
 * Before signing: every choice made has to be in the proposal being signed. Returns what isn't (a choice
 * made, or changed, after this proposal was prepared). A choice at no change in price that the proposal
 * says nothing about is fine.
 */
export function choicesNotInProposal(j: Job): Selection[] {
  const s = sr(j), inc = s.proposalChoices;
  return (s.selections ?? []).filter((x) => {
    const c = x.chosen;
    if (!c || c.state !== 'pending-proposal') return false;
    if (inc?.[x.id] === c.optionId) return false;
    return !(c.priceDelta === 0 && inc?.[x.id] === undefined);
  });
}

/** At signing: the choices in the proposal are what's in force. */
export function settleAtSigning(j: Job, version: number, at = Date.now()) {
  const s = sr(j), inc = s.proposalChoices ?? {};
  for (const x of s.selections ?? []) {
    const c = x.chosen;
    if (c && c.state === 'pending-proposal') { x.chosen = { ...c, state: 'in-agreement', proposalVersion: version }; x.settled = x.chosen; continue; }
    const optId = inc[x.id], o = optId ? x.options.find((o) => o.id === optId) : undefined;
    if (o && !c) { x.settled = { optionId: o.id, label: o.label, priceDelta: o.priceDelta, rev: x.rev, by: 'The proposal', at, ip: '', state: 'in-agreement', proposalVersion: version }; x.chosen = x.settled; }
  }
}

/** A change order made for choices: they must be the client's current choices, each waiting for one. */
export function linkChangeOrder(j: Job, coId: string, coNumber: number, refs: { id: string; optionId: string }[]): string | null {
  const s = sr(j);
  for (const r of refs) {
    const x = (s.selections ?? []).find((y) => y.id === r.id);
    if (!x) return `There’s no selection “${r.id}” on this job.`;
    if (x.chosen?.optionId !== r.optionId) return `The client’s choice for “${x.title}” is now ${x.chosen ? `“${x.chosen.label}”` : 'not made'}: make the change order for that.`;
    if (x.chosen.state !== 'awaiting-change-order') return `The choice for “${x.title}” doesn’t need a change order.`;
  }
  for (const r of refs) { const x = s.selections!.find((y) => y.id === r.id)!; x.chosen = { ...x.chosen!, changeOrderId: coId, changeOrderNumber: coNumber, baseDelta: x.settled?.priceDelta ?? 0 }; }
  s.coChoices = { ...(s.coChoices ?? {}), [coId]: refs };
  return null;
}

/** Signing a change order: refused if a choice it settles has changed since; otherwise those choices are in force. */
export function changeOrderOutdated(j: Job, coId: string): Selection | undefined {
  const s = sr(j);
  return (s.coChoices?.[coId] ?? []).map((r) => (s.selections ?? []).find((x) => x.id === r.id && !(x.chosen?.optionId === r.optionId && x.chosen.changeOrderId === coId)) ?? null).find((x) => x) ?? undefined;
}
export function settleChangeOrder(j: Job, coId: string, at = Date.now()) {
  const s = sr(j);
  for (const r of s.coChoices?.[coId] ?? []) {
    const x = (s.selections ?? []).find((y) => y.id === r.id);
    if (!x?.chosen || x.chosen.changeOrderId !== coId) continue;
    if (x.settled) x.history = [...(x.history ?? []), { ...x.settled, supersededAt: at, why: `replaced by change order ${x.chosen.changeOrderNumber ?? ''}`.trim() }];
    x.chosen = { ...x.chosen, state: 'in-change-order' };
    x.settled = x.chosen;
  }
}

/**
 * Choices and change orders side by side, with anything that doesn't add up: a choice waiting with no
 * change order sent (or one declined or taken back), and a change order whose amount isn't the price
 * change of the choices it settles.
 */
export function reconcile(j: Job): { selections: { id: string; title: string; chosen?: Choice; inForce?: Choice; delta: number; changeOrder?: { number: number; state: string }; problem?: string }[]; changeOrders: { number: number; amount: number; choices: number; problem?: string }[] } {
  const s = sr(j);
  const cos = j.changeOrders ?? [];
  const coState = (c: (typeof cos)[number]) => (c.signature ? 'approved' : c.declined ? 'declined' : c.voided ? 'taken back' : 'waiting for the client');
  const selections = (s.selections ?? []).map((x) => {
    const co = x.chosen?.changeOrderId ? cos.find((c) => c.id === x.chosen!.changeOrderId) : undefined;
    let problem: string | undefined;
    if (x.chosen?.state === 'awaiting-change-order') problem = !co ? 'waiting for a change order: none sent yet' : co.declined ? `change order ${co.number} was declined` : co.voided ? `change order ${co.number} was taken back` : undefined;
    return { id: x.id, title: x.title, ...(x.chosen ? { chosen: x.chosen } : {}), ...(x.settled ? { inForce: x.settled } : {}), delta: x.chosen?.state === 'awaiting-change-order' ? choiceDelta(x) : 0, ...(co ? { changeOrder: { number: co.number, state: coState(co) } } : {}), ...(problem ? { problem } : {}) };
  });
  const changeOrders = cos.filter((c) => s.coChoices?.[c.id]?.length && !c.voided).map((c) => {
    const refs = s.coChoices![c.id];
    // Each choice's price change against what was in force when the change order was made
    const expected = refs.reduce((t, r) => {
      const x = (s.selections ?? []).find((y) => y.id === r.id);
      const ch = x ? [x.chosen, x.settled, ...(x.history ?? [])].find((h) => h?.changeOrderId === c.id) : undefined;
      return t + (ch ? ch.priceDelta - (ch.baseDelta ?? 0) : 0);
    }, 0);
    const problem = Math.abs(expected - c.amount) > 0.5 ? `its amount (${money(c.amount)}${c.amount < 0 ? ' credit' : ''}) isn’t the price change of the choices it settles (${expected < 0 ? '−' : ''}${money(expected)})` : undefined;
    return { number: c.number, amount: c.amount, choices: refs.length, ...(problem ? { problem } : {}) };
  });
  return { selections, changeOrders };
}

/** What the client still has to do, soonest first. */
export function outstanding(j: Job, today = new Date().toISOString().slice(0, 10)): { text: string; href: string; due?: string; late?: boolean }[] {
  const s = sr(j);
  const out: { text: string; href: string; due?: string; late?: boolean }[] = [];
  const waiting = !j.signature ? choicesNotInProposal(j) : [];
  if (j.proposal?.version && !j.signature && !j.cancelled && !waiting.length) out.push({ text: 'Review and sign the proposal', href: '#signing' });
  for (const inv of (j.invoices ?? []).filter((i) => i.balance > 0.005)) out.push({ text: `Pay ${invLabel(inv.kind)}: ${money(inv.balance)}`, href: inv.link || '#signing' });
  if (j.drawings && j.signature && !(s.approvals ?? []).some((a) => a.kind === 'drawings' && a.version === j.drawings!.version)) out.push({ text: `Approve the drawings (version ${j.drawings.version})`, href: 'drawings#approve' });
  for (const c of (j.changeOrders ?? []).filter((c) => !c.signature && !c.declined && !c.voided)) out.push({ text: `Review change order ${c.number ?? ''}: ${c.title}`.replace('  ', ' '), href: `change/${c.id}` });
  if (waiting.length && !j.cancelled) out.push({ text: `Nothing to sign yet: we’re updating the proposal to include your ${waiting.length === 1 ? `choice for ${waiting[0].title}` : `${waiting.length} choices`}, and will let you know when it’s ready`, href: '#choices' });
  for (const x of (s.selections ?? []).filter((x) => x.required && !x.chosen && !x.settled)) out.push({ text: `Choose: ${x.title}`, href: `#sel-${x.id}`, ...(x.deadline ? { due: x.deadline, late: x.deadline < today } : {}) });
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
  for (const x of s.selections ?? []) for (const c of [...(x.history ?? []), ...(x.chosen ? [x.chosen] : [])].filter((c, i, a) => c.by !== 'The proposal' && a.findIndex((d) => d.at === c.at && d.optionId === c.optionId) === i)) ev.push({ at: ymd(c.at), text: `Chose ${c.label} for ${x.title}`, done: true });
  for (const m of s.info?.milestones ?? []) ev.push({ at: m.date ?? '', text: m.label, done: !!m.done });
  // Done first (in date order; done without a date after the dated ones), then what's planned (dated, then not yet scheduled)
  const rank = (e: { at: string; done: boolean }) => (e.done ? (e.at ? 0 : 1) : e.at ? 2 : 3);
  return ev.sort((a, b) => rank(a) - rank(b) || a.at.localeCompare(b.at));
}

/** The showroom's sections on the project page. */
export function showroomHtml(j: Job, base: string, today = new Date().toISOString().slice(0, 10), selWhy?: { id: string; why: string }): string {
  const s = sr(j);
  const base_ = base;
  const todo = outstanding(j, today);
  const parts: string[] = [];
  if (todo.length) parts.push(`<section class="card" id="todo"><h2>What’s next for you</h2><ul class="todo">${todo.map((t) => `<li${t.late ? ' class="late"' : ''}><a href="${t.href.startsWith('#') || t.href.startsWith('http') ? t.href : `${base}/${t.href}`}">${esc(t.text)}</a>${t.due ? ` <span class="muted">by ${esc(dateText(t.due))}${t.late ? ' (past due)' : ''}</span>` : ''}</li>`).join('')}</ul></section>`);
  const alts = s.info?.alternatives ?? [];
  if (alts.length > 1) parts.push(`<section class="card"><h2>The designs we priced</h2><div class="alts">${alts.map((a) => `<div class="alt${a.current ? ' cur' : ''}"><h3>${esc(a.name)}${a.current ? ' <span class="muted">(this proposal)</span>' : ''}</h3>${a.ref ? `<p class="muted">Design reference ${esc(a.ref)}</p>` : ''}<p class="big">${money(a.total)}</p><ul>${a.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>`).join('')}</div><p class="muted">Prefer another design? Say so below and we’ll send you that proposal to sign.</p></section>`);
  const sels = s.selections ?? [];
  const notIn = new Set(choicesNotInProposal(j).map((x) => x.id));
  const signed = signedJob(j);
  const stateText = (x: Selection): string => {
    const c = x.chosen;
    if (!c) return x.settled ? `In your agreement: ${esc(x.settled.label)}.` : '';
    const who = c.by === 'The proposal' ? '' : `, by ${esc(c.by)}`;
    const head = `Chosen: ${esc(c.label)}${who}`;
    switch (c.state) {
      case 'pending-proposal': return notIn.has(x.id) ? `${head}. It isn’t in the proposal on this page yet: we’ll send an updated proposal that includes it, and that’s the one to sign.` : `${head}. It’s included in the proposal on this page.`;
      case 'in-agreement': return `${head}. It’s part of your signed agreement.`;
      case 'confirmed': return `${head}.`;
      case 'in-change-order': return `${head}. Approved with change order ${c.changeOrderNumber ?? ''}.`.replace(' .', '.');
      case 'awaiting-change-order': return `${head}. It changes your signed agreement${x.settled ? ` (now: ${esc(x.settled.label)})` : ''}, so it takes effect only once you approve the change order we send for it${c.changeOrderNumber ? ` (change order ${c.changeOrderNumber})` : ''}. Until then your agreement stands as signed.`;
    }
  };
  if (sels.length) parts.push(`<section class="card" id="choices"><h2>Choices to make</h2>${sels.map((x) => {
    const cur = x.chosen?.optionId;
    const base = x.settled?.priceDelta ?? 0;
    const priceText = (o: SelectionOption) => { const d = o.priceDelta - (signed ? base : 0); return d ? ` <b>${d > 0 ? 'adds' : 'saves'} ${money(d)}</b>` : ' <span class="muted">no change in price</span>'; };
    const flash = selWhy && selWhy.id === x.id ? `<p class="warn">${esc(selWhy.why)}</p>` : '';
    return `<form class="sel" id="sel-${esc(x.id)}" method="post" action="${base_}/select"><input type="hidden" name="selection" value="${esc(x.id)}"><input type="hidden" name="rev" value="${esc(x.rev)}"><h3>${esc(x.title)}${x.deadline ? ` <span class="muted">by ${esc(dateText(x.deadline))}</span>` : ''}</h3>${flash}
${x.options.map((o) => `<label class="chk"><input type="radio" name="option" value="${esc(o.id)}"${cur === o.id ? ' checked' : ''} required> <span>${esc(o.label)}${priceText(o)}${o.note ? `<br><span class="muted">${esc(o.note)}</span>` : ''}</span></label>`).join('')}
${x.chosen || x.settled ? `<p class="${x.chosen?.state === 'awaiting-change-order' || notIn.has(x.id) ? 'warn' : 'ok'}">${stateText(x)}</p>` : ''}
${signed ? '<p class="muted">On a signed agreement, changing a choice that’s part of it, or one that changes the price, takes effect once you approve the change order we send for it.</p>' : ''}
<p class="row"><input type="text" name="name" placeholder="Your name" autocomplete="name" required> <button class="btn">${x.chosen ? 'Change my choice' : 'Save my choice'}</button></p></form>`;
  }).join('')}</section>`);
  const tl = timeline(j);
  if (tl.length) parts.push(`<section class="card"><h2>Timeline</h2><ol class="tl">${tl.map((e) => `<li class="${e.done ? 'done' : 'next'}"><span class="muted">${e.done ? (e.at ? `${esc(dateText(e.at))} ✓` : 'Done ✓') : e.at ? `${esc(dateText(e.at))} (planned)` : 'To be scheduled'}</span> ${esc(e.text)}</li>`).join('')}</ol></section>`);
  if (j.signature && (s.info?.care || s.info?.warranty)) parts.push(`<section class="card"><h2>Care and warranty</h2>${s.info?.care ? `<details><summary>Caring for ${esc(s.info?.careFor || 'your cabinetry')}</summary>${paras(s.info.care)}</details>` : ''}${s.info?.warranty ? `<details><summary>Warranty</summary>${paras(s.info.warranty)}</details>` : ''}</section>`);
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

/** The drawings, said one way everywhere: approved (and when), waiting for approval, or a revision that replaces an approved set. */
export function drawingsState(j: Job): { approved?: Approval; replaces?: Approval; text: string } {
  const s = sr(j);
  if (!j.drawings) return { text: '' };
  const v = j.drawings.version;
  const mine = (s.approvals ?? []).filter((a) => a.kind === 'drawings');
  const approved = mine.find((a) => a.version === v);
  if (approved) return { approved, text: `You approved version ${v} on ${new Date(approved.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })}. Building follows this version.` };
  const replaces = [...mine].sort((a, b) => b.version - a.version)[0];
  if (replaces) return { replaces, text: `Version ${v} replaces version ${replaces.version}, which you approved. Please look it over and approve it: building follows the version you approve.` };
  return { text: `Version ${v} is ready for your review and approval.` };
}
