// The customer side of a job: who they are, what they want, what was measured on site, and where
// their folder lives in Dropbox (/CJC/Jobs/<stage>/<Last, First - Location>). The documents written
// into that folder are built here as plain text so they read well in the Dropbox app.
import { jobRooms } from './rooms';
import { forCustomer } from './moldings';
import { cardLines, cardOf, checkDiscountOf, paySchedule, payWaysText, pctText as discPct } from './payDiscount';
import type { Project } from './types';
import { finishingItems } from './finishing';
import { agreementLines, priceQuote, proposalScope, quoteOf } from './quote';
import { eagleRequests, requestText } from './eagleRequest';
import { hardwareOrder, hardwareText } from './hardware';
import { hardwareScope, hasHardware } from './pulls';
import { visitsDoc } from './meeting';
import { releaseOf } from './release';
import { LOGO } from '../drawings/logo';
import { furnitureDrawingsHtml } from '../drawings/pieceViews';
import { pickOnly, proposalSummary, withOptions } from './proposal';
import { AUTO, defaultFinalLabel, isAuto, paymentSchedule, paymentsOf, pctText } from './schedule';

export const JOBS_ROOT = '/CJC/Jobs';

/** Cody's stage folders, in the order a job moves through them. */
export const stages = [
  { id: 'quote', folder: 'To quote', label: 'To quote' },
  { id: 'sold', folder: 'Sold Jobs', label: 'Sold' },
  { id: 'progress', folder: 'In Progress', label: 'In progress' },
  { id: 'completed', folder: 'Completed', label: 'Completed' },
  { id: 'notsold', folder: 'Not sold', label: 'Not sold' },
  { id: 'tm', folder: 'T&M', label: 'T&M' },
  { id: 'notcompleted', folder: 'Not Completed', label: 'Not completed' },
] as const;
export type StageId = (typeof stages)[number]['id'];
export const stageById = (id: StageId) => stages.find((s) => s.id === id)!;
export const stageByFolder = (folder: string) => stages.find((s) => s.folder.toLowerCase() === folder.toLowerCase());

export interface Measurement { id: string; what: string; size: string; note: string }
export interface ClientTodo { id: string; text: string; done: boolean }

export interface ClientInfo {
  first: string;
  last: string;
  /** Second person on the job, e.g. "Michael". */
  partner: string;
  /** Town for the folder name. */
  location: string;
  address: string;
  phone: string;
  phone2: string;
  email: string;
  /** How they found CJC. */
  source: string;
  /** The project in Cody's words, from the first meeting. */
  scope: string;
  notes: string;
  measurements: Measurement[];
  todos: ClientTodo[];
  metOn: string;
  /** Visits on site, from the meeting screen. */
  visits?: import('./meeting').Visit[];
  /** The sales record: inquiry, qualification, consultation, quote, follow-up, sold or lost and why. */
  lead?: import('./pipeline').Lead;
}

export interface DropboxLink {
  /** Dropbox's id for the folder; it stays the same when the folder moves. */
  id: string;
  /** Where it was last seen. */
  path: string;
  stage: StageId;
  /** When each document was last written. */
  saved?: Record<string, number>;
  /** Dropbox's revision of the design file as this copy last read or wrote it: a different one there means another device saved since. */
  rev?: string;
  /** Documents a save meant to write that didn't make it (the design was saved): out of date until saved again. */
  stale?: string[];
  /** How the design was last saved: through the portal (the revision checked in the same step) or the connector (checked first, then written). */
  via?: 'portal' | 'connector';
}

export const emptyClient: ClientInfo = { first: '', last: '', partner: '', location: '', address: '', phone: '', phone2: '', email: '', source: '', scope: '', notes: '', measurements: [], todos: [], metOn: '' };
export const clientOf = (p: Project): ClientInfo => ({ ...emptyClient, ...p.client });

const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
/** "Pope, Melissa - West Boylston". */
export function folderName(c: ClientInfo): string {
  const name = [clean(c.last), clean(c.first)].filter(Boolean).join(', ');
  const loc = clean(c.location);
  return loc ? `${name} - ${loc}` : name;
}
export const clientName = (c: ClientInfo) => [c.first, c.partner].filter(Boolean).join(' & ') + (c.last ? ` ${c.last}` : '');

/** Read "Last, First - Location" back, for folders made before the app (often just "Last"). */
export function parseFolderName(name: string): Partial<ClientInfo> {
  const [who, location = ''] = name.split(/\s+-\s+/);
  const [last, first = ''] = who.split(/\s*,\s*/);
  return { last: last.trim(), first: first.trim(), location: location.trim() };
}

export const COMPANY = ['CJC Custom Carpentry LLC', '50 Beaman Rd, Suite 1A, Sterling, MA 01564', 'Phone: (508) 215-6295', 'CSL License #CS-119119 · HIC License #207489'];
const date = (t = Date.now()) => new Date(t).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' });

/** The client info sheet, as Markdown: readable as plain text on a phone. */
export function clientInfoDoc(p: Project): string {
  const c = clientOf(p);
  const lines = [
    `# ${clientName(c) || 'Client'}`,
    '',
    `| | |`, `|---|---|`,
    `| Address | ${c.address} |`,
    `| Cell | ${c.phone}${c.phone2 ? ` · ${c.phone2}` : ''} |`,
    `| Email | ${c.email} |`,
    ...(c.source ? [`| Found us | ${c.source} |`] : []),
    ...(c.metOn ? [`| First meeting | ${c.metOn} |`] : []),
    '',
    '## Project scope',
    c.scope || '_Not written yet._',
  ];
  if (c.measurements.length) {
    lines.push('', '## Measurements', '', '| What | Size | Notes |', '|---|---|---|', ...c.measurements.map((m) => `| ${m.what} | ${m.size} | ${m.note} |`));
  }
  if (c.notes) lines.push('', '## Notes', c.notes);
  lines.push(...visitsDoc(c.visits));
  if (c.todos.length) lines.push('', '## To do', ...c.todos.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`));
  lines.push('', `_Updated ${date()} by Cabinet Studio._`);
  return lines.join('\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

/** The purchase agreement's price lines: workload, adjustment and rounding spread over them so they add up to the total. */
export function proposalLines(full: Project): { key: string; label: string; price: number }[] {
  // The base proposal: options are priced on their own and added when the customer picks them
  return agreementLines(withOptions(full));
}

/** What the client sees as the proposal's title: yours, or "Smith Project Proposal" from their last name. */
export function proposalTitle(p: Project): string {
  if (p.proposalTitle?.trim()) return p.proposalTitle.trim();
  const last = clientOf(p).last?.trim();
  return last ? `${last} Project Proposal` : 'Your Project Proposal';
}

/** The price and the first payment the purchase agreement asks for (the deposit). */
export function quoteTotals(p: Project): { total: number; deposit: number } {
  const total = priceQuote(withOptions(p)).total;
  return { total, deposit: paymentSchedule(p, total)[0].amount };
}

/** The schedule when the client picks every item: each payment as a share of what they choose. */
export function pickScheduleHtml(p: Project, sep = '<br>'): string {
  if (isAuto(p)) {
    // The automatic schedule, said as the rule for each kind of item offered
    const builtIns = [...p.cabinets.filter((c) => c.option?.trim()), ...(p.quote?.extras ?? []).filter((e) => e.option?.trim())].length > 0;
    const furniture = [...(p.furniture ?? []), ...(p.beds ?? []), ...(p.cases ?? [])].some((x) => x.option?.trim());
    const site = quoteOf(p).paintWhen === 'site';
    const pc = (v: number) => `${Math.round(v * 100)}%`;
    const out: string[] = [];
    if (builtIns) out.push(site
      ? `Built-ins: ${pc(AUTO.builtDeposit)} at signing; over ${money(AUTO.threeOver)} of built-ins, ${pc(AUTO.atInstall)} at installation and the balance on completion, after painting; ${money(AUTO.threeOver)} or less, the balance on completion`
      : `Built-ins: ${pc(AUTO.builtDeposit)} at signing, the balance at installation`);
    if (furniture) out.push(`Furniture: ${pc(AUTO.furnitureDeposit)} at signing, the balance on delivery`);
    return out.map(esc).join(sep);
  }
  const steps = paymentsOf(p).map((s) => `${esc(s.label.trim() || 'Payment')} – ${s.amount != null ? money(s.amount) : `${pctText(s.pct ?? 0)} of the items chosen`}`);
  return [...steps, `${esc(p.quote?.finalPaymentLabel?.trim() || defaultFinalLabel)} – the balance`].join(sep);
}

/** The schedule as agreement lines; with options, each payment's share of what's chosen is noted. */
export function scheduleHtml(p: Project, total: number, withOptions: boolean, sep = '<br>'): string {
  return paymentSchedule(p, total).map((l) => `${esc(l.label)} – ${money(l.amount)}${withOptions ? ` (plus ${pctText(l.pct)} of options chosen)` : ''}`).join(sep);
}

/** Scope of work and purchase agreement, laid out like Cody's Word template; opens in a browser or Word and prints to PDF.
 *  `online` is the copy for the client portal, which is signed electronically on the page instead of on signature lines. */
/** The quote document the customer reads, with no supplier names in it. */
export const quoteDoc = (p: Project, opts: { online?: boolean } = {}): string => forCustomer(quoteDocRaw(p, opts));

function quoteDocRaw(p: Project, opts: { online?: boolean } = {}): string {
  const c = clientOf(p);
  const base = withOptions(p);
  const r = priceQuote(base);
  const summary = proposalSummary(p);
  const full = p.proposalDetail === 'full';
  const rounded = proposalLines(p);
  const d = checkDiscountOf(p);
  // Every item an option: the client picks, and the total is what they pick
  const pick = pickOnly(p);
  const head = `<div class="co"><img src="${LOGO}" alt="CJC Custom Carpentry" style="height:.62in;display:block;margin-bottom:6px">${COMPANY.slice(1).map(esc).join('<br>')}</div>`;
  const who = `<table class="who"><tr><th>Client Name</th><td>${esc(clientName(c))}</td></tr><tr><th>Project Address</th><td>${esc(c.address)}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(clientName(c) || 'Quote')} - ${esc(p.name)}</title>
<style>body{font:11pt/1.45 Georgia,serif;max-width:7.5in;margin:.6in auto;color:#111}.co{font-size:10pt;margin-bottom:18px}h1{font-size:15pt;text-align:center;letter-spacing:.06em;margin:18px 0}
h3{font-size:12pt;margin:16px 0 4px}ul{margin:4px 0 8px;padding-left:20px}ul li{margin:4px 0}table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top}th{width:34%;background:#f3f1ec;font-weight:600}
.price td:last-child{text-align:right;white-space:nowrap}.total td{font-weight:700}ol li{margin:6px 0}.sign{margin-top:48px;display:grid;grid-template-columns:2fr 1fr;gap:28px 24px}.sign div{border-top:1px solid #111;padding-top:4px;font-size:10pt}
.page{page-break-after:always}@media print{body{margin:0}}</style></head><body>
<section class="page">${head}<h1>PROJECT SCOPE OF WORK</h1>${who}${c.phone ? `<tr><th>Cell Phone</th><td>${esc(c.phone)}</td></tr>` : ''}${c.email ? `<tr><th>E-Mail</th><td>${esc(c.email)}</td></tr>` : ''}</table>
<h2>${esc(proposalTitle(p))}</h2>
${c.scope ? `<p>${esc(c.scope).replace(/\n/g, '<br>')}</p>` : ''}
${full ? `<ol>${proposalScope(base).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${base.cabinets.length ? `<h3>Finishing</h3><ul>${finishingItems(base).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`
    : summary.areas.map((a) => `<h3>${esc(a.title)}</h3><ul>${a.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}
${!full && summary.materials.length ? `<h3>Materials &amp; finishes</h3><table class="mat">${summary.materials.map((m) => `<tr><th>${esc(m.label)}</th><td>${esc(m.value)}</td></tr>`).join('')}</table>` : ''}
${!full ? '' : r.extras.length ? `<p><b>Additional work:</b> ${r.extras.map((e) => esc(e.label)).join('; ')}</p>` : ''}
${summary.options.length && pick ? `<h3>Choose the items you’d like</h3><p>Each item is priced on its own, its painting included, so you can do one now and others later. Choose more than one and the total is what doing them together costs, which is less than their prices added up, since they share setup, delivery and the painter’s visit. The total is the items you choose at signing.</p><ul>${summary.options.map((o) => `<li><b>${esc(o.label)}</b> (${money(o.price)})${o.items.length ? `: ${o.items.map(esc).join('; ')}` : ''}</li>`).join('')}</ul>` : summary.options.length ? `<h3>Options</h3><p>Added to the work above only when chosen at signing:</p><ul>${summary.options.map((o) => `<li><b>${esc(o.label)}</b> (${money(o.price)})${o.items.length ? `: ${o.items.map(esc).join('; ')}` : ''}</li>`).join('')}</ul>` : ''}
${furnitureDrawingsHtml(base)}
<p>${full ? 'Final dimensions will be field verified.' : jobRooms(p).some((r) => r.project.cabinets.length > 0) ? 'Sizes shown are approximate; exact sizes are set on the shop drawings you approve after signing, from measurements taken on site.' : 'Sizes shown are approximate; exact sizes are set on the drawings you approve after signing.'} ${approvalNote(p)}${hardwareScope(p).map((t) => ` ${t}.`).join('')}</p></section>
<section>${head}<h1>PURCHASE AGREEMENT</h1>${who}<tr><th>Agreement Date</th><td>${date()}</td></tr><tr><th>Estimated Start Date</th><td>${esc(p.proposalStart ?? '')}</td></tr><tr><th>Project Duration</th><td>${esc(p.proposalDuration ?? '')}</td></tr></table>
<p style="font-size:9.5pt">The above Estimated Start Date is an approximation valid on the above listed Agreement Date and is used for planning purposes only. CJC Custom Carpentry, LLC cannot be held responsible for delays caused by weather or other unforeseen circumstances before or during the project. All pricing is valid for (14) days from agreement date.</p>
${pick ? `<table class="price">${summary.options.map((o) => `<tr><th>${esc(o.label)}</th><td>${money(cardOf(o.price, d))}${d ? ` (${money(o.price)} by check or bank transfer)` : ''}</td></tr>`).join('')}</table><p style="font-size:9.5pt">${opts.online ? 'The items you choose when signing make up the total and are listed with the signature; the deposit and final payment follow that total.' : 'Items chosen: ____________________ &nbsp; Total Project Investment: $__________'}</p>
<p><b>Project Payment Schedule</b><br>${pickScheduleHtml(p)}${d ? `<br>Paying by check or bank transfer takes ${discPct(d)} off.` : ''}</p>` : `<table class="price">${cardLines(rounded, d).map((l) => `<tr><th>${esc(l.label)}</th><td>${money(l.price)}</td></tr>`).join('')}<tr class="total"><th>Total Project Investment${summary.options.length ? ' (before options)' : ''}</th><td>${money(cardOf(r.total, d))}</td></tr>${d ? `<tr class="total"><th>Paying by check or bank transfer: ${discPct(d)} off</th><td>${money(r.total)}</td></tr>` : ''}</table>
${summary.options.length ? `<table class="price">${summary.options.map((o) => `<tr><th>Option: ${esc(o.label)}</th><td>add ${money(cardOf(o.price, d))}${d ? ` (${money(o.price)} by check or bank transfer)` : ''}</td></tr>`).join('')}</table><p style="font-size:9.5pt">${opts.online ? 'Options chosen when signing are added to the total and listed with the signature; the deposit and final payment follow that total.' : 'Options chosen: ____________________ &nbsp; Total with options: $__________'}</p>` : ''}
<p><b>Project Payment Schedule</b><br>${d ? paySchedule(p, r.total, d).map((l) => `${esc(l.label)} – ${money(l.card)} (${money(l.check)} by check or bank transfer)${summary.options.length ? ` (plus ${pctText(l.pct)} of options chosen)` : ''}`).join('<br>') : scheduleHtml(p, r.total, summary.options.length > 0)}</p>`}
${payWaysText(p) ? `<p style="font-size:9.5pt">${esc(payWaysText(p))}</p>` : ''}
${d ? `<p style="font-size:9.5pt">Prices listed are for paying by card. Paying by check or bank transfer takes ${discPct(d)} off every amount, as shown.${opts.online ? ' You choose how you’ll pay when you sign.' : ' Paying by: &#9744; check or bank transfer &nbsp; &#9744; card'}</p>` : ''}
<p style="font-size:9.5pt">This agreement supersedes all conversations, statements, and agreements expressed or implied between the parties, their agents and representatives.</p>
${opts.online ? '<p style="font-size:9.5pt"><b>The Terms and Conditions are part of this agreement.</b> It is signed electronically on the project page.</p>' : '<div class="sign"><div>Owner</div><div>Date</div><div>CJC Custom Carpentry, LLC</div><div>Date</div></div>'}</section></body></html>`;
}

/** Eagle requests and the Woodworker Express hardware list, once the job is released. */
export function ordersDoc(p: Project): string {
  const rel = releaseOf(p);
  const hw = hardwareOrder(p);
  const job = clientOf(p).last || p.name;
  const out = [`# Orders: ${clientName(clientOf(p)) || p.name}`, '', `Deposit: ${rel.depositDate || 'not recorded'}${rel.depositAmount ? ` (${money(rel.depositAmount)})` : ''}`, ''];
  for (const req of eagleRequests(p)) out.push('```', requestText(job, req), '```', '');
  if (hw.lines.length) out.push('```', hardwareText(job, hw), '```', '');
  return out.join('\n');
}

/** What the client approves before work starts: door style only where there are doors; the wood and finish for furniture. */
function approvalNote(p: Project): string {
  const cabinetry = jobRooms(p).some((r) => r.project.cabinets.length > 0);
  const furniture = (p.furniture?.length ?? 0) + (p.beds?.length ?? 0) + (p.cases?.length ?? 0) > 0;
  const what = [...(cabinetry ? ['door style'] : []), ...(cabinetry || furniture ? ['finish'] : []), ...(hasHardware(p) ? ['hardware'] : [])];
  if (!what.length) return '';
  const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : what[0];
  return `The homeowner will approve the ${list}${furniture && !cabinetry ? ' (with a finished sample of the wood)' : ''} before ${cabinetry ? 'ordering' : 'the lumber is milled'}.`;
}
