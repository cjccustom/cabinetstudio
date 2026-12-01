// Consultation packet: an offline, iPad-ready set of PDFs for a customer visit on a quote already sent.
// Built from the job's own Cabinet Studio design and its sent proposal, with the app's existing pieces:
// the customer drawing set (customerSet), the meeting screen's site checklist and utility kinds, and the
// print path used for the drawing sets. Read-only toward the job: the design and the proposal as sent are
// copied byte for byte (and checked) and never changed; nothing is recalculated or re-priced.
//
//   esbuild … && node out.mjs <design.json> <outdir> [<sent proposal .html>] [<photo.jpg> …]
//
// Output (keep it private, in the client's folder, never in the repository):
//   0 READ ME.txt, 1 Proposal v1 as sent.pdf (+ the .html copy), 2 Drawings.pdf,
//   3 Consultation worksheet.pdf (checklist, dimensions, utilities, selections, follow-ups; for the
//   Pencil in Files), 4 Site photos.pdf, Cabinet Studio design (as sent).json, manifest.json
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { normalize } from '../src/store';
import { customerSet, drawingsOf, setDocument } from '../src/drawings/sheets';
import { siteChecks, utilityKinds } from '../src/model/meeting';
import { clientName, clientOf } from '../src/model/client';
import { wallNames } from '../src/model/layout';
import { fmt } from '../src/units';
import type { Project } from '../src/model/types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const kinds: Record<string, string> = { base: 'Base', wall: 'Wall', tall: 'Tall', pilaster: 'Pilaster', shelf: 'Shelf', mantel: 'Mantel' };

/** The worksheet: what's known, read-only, and room to write; letter, portrait, for markup with the Pencil. */
export function worksheetHtml(p: Project, today: string): string {
  const c = clientOf(p);
  const who = clientName(c) || p.name;
  const walls = [...new Set(p.cabinets.map((x) => x.wall))];
  const lines = (n: number) => Array.from({ length: n }, () => '<div class="ln"></div>').join('');
  const cab = p.cabinets.map((x) => `<tr><td>${esc(x.name || '')}</td><td>${esc(kinds[x.kind] ?? x.kind)}</td><td>${esc(wallNames[x.wall])}</td><td>${esc(fmt(x.width))} W × ${esc(fmt(x.height))} H × ${esc(fmt(x.depth))} D</td><td class="w"></td></tr>`).join('');
  const checks = siteChecks.map((g) => `<h3>${esc(g.group)}</h3><table class="g"><tbody>${g.items.map((i) => `<tr><td class="box">□ OK □ Issue □ N/A</td><td><b>${esc(i.label)}</b>${i.hint ? `<div class="hint">${esc(i.hint)}</div>` : ''}</td><td class="w"></td></tr>`).join('')}</tbody></table>`).join('');
  const util = `<table class="g"><thead><tr><th>Kind</th><th>Wall</th><th>Center from left corner</th><th>Center off floor</th><th>Note</th></tr></thead><tbody>${Array.from({ length: 10 }, () => `<tr><td class="hint">${Object.values(utilityKinds).join(' · ')}</td><td></td><td></td><td></td><td class="w"></td></tr>`).join('')}</tbody></table>`;
  const dims = `<table class="g"><thead><tr><th>Wall</th><th>As designed</th><th>Measured</th><th>Note</th></tr></thead><tbody>${[
    ...walls.map((w) => `<tr><td>${esc(wallNames[w])} wall length</td><td>${esc(fmt(w === 'left' || w === 'right' ? p.room.depth : p.room.width))}</td><td></td><td class="w"></td></tr>`),
    `<tr><td>Ceiling height (left / middle / right)</td><td>${esc(fmt(p.room.height))}</td><td></td><td class="w"></td></tr>`,
    `<tr><td>Floor level along the run (high point)</td><td>—</td><td></td><td class="w"></td></tr>`,
    `<tr><td>Walls plumb / square at corners</td><td>—</td><td></td><td class="w"></td></tr>`,
    ...Array.from({ length: 4 }, () => '<tr><td></td><td></td><td></td><td class="w"></td></tr>'),
  ].join('')}</tbody></table>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Consultation worksheet</title><style>
@page{size:8.5in 11in;margin:.5in}
body{font:10.5pt/1.35 -apple-system,"Helvetica Neue",Arial,sans-serif;color:#111;margin:0}
h1{font-size:17pt;margin:0 0 2pt}h2{font-size:12.5pt;margin:14pt 0 4pt;border-bottom:1.5px solid #111;padding-bottom:2pt;break-after:avoid}h3{font-size:10.5pt;margin:8pt 0 2pt;break-after:avoid}
.sub{color:#444;margin:0 0 6pt}.hint{color:#555;font-size:8.5pt}.ro{background:#f2f2f2;border:1px solid #ccc;padding:5pt 7pt;margin:4pt 0}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4pt 5pt;vertical-align:top;text-align:left}th{background:#eee;font-size:9pt}
td.w{width:38%}td.box{white-space:nowrap;font-size:9pt;width:1%}tr{break-inside:avoid}.ln{border-bottom:1px solid #aaa;height:22pt}
.pb{break-before:page}
</style></head><body>
<h1>Consultation worksheet</h1>
<p class="sub">${esc(who)} · ${esc(p.name)} · visit ${esc(today)}</p>
<div class="ro"><b>Read-only reference.</b> The price and scope are as issued in <b>Proposal v1</b> (file 1); nothing here changes them. Record changes discussed below as notes for a revised proposal, not as a new price.</div>
<h2>As designed (from the design file)</h2>
<table class="g"><thead><tr><th>Cabinet</th><th>Kind</th><th>Wall</th><th>Size</th><th>Changes discussed</th></tr></thead><tbody>${cab}</tbody></table>
<h2>Visit notes</h2>${lines(9)}
<h2>Selections discussed</h2>
<table class="g"><tbody>${['Door style', 'Finish / paint color', 'Wood species or stain', 'Hardware (knobs, pulls)', 'Interior options (shelves, pullouts, organizers)', 'Countertop / top', 'Lighting', 'Other'].map((s) => `<tr><td style="width:30%"><b>${s}</b></td><td></td></tr>`).join('')}</tbody></table>
<h2 class="pb">Dimensions (field check)</h2>${dims}
<h2>Utility locations</h2><p class="hint">Center measured from the left corner of the wall, facing it, and off the finished floor.</p>${util}
<h2 class="pb">Site checklist</h2>${checks}
<h2>Follow-ups</h2><table class="g"><thead><tr><th>What</th><th>Who</th><th>By when</th></tr></thead><tbody>${Array.from({ length: 8 }, () => '<tr><td style="height:18pt"></td><td style="width:18%"></td><td style="width:18%"></td></tr>').join('')}</tbody></table>
<h2>Sketch</h2><div style="border:1px solid #999;height:3.2in"></div>
</body></html>`;
}

const photosHtml = (photos: string[]) => `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:8.5in 11in;margin:.4in}body{margin:0;font:10pt -apple-system,Arial,sans-serif}figure{margin:0 0 .2in;break-inside:avoid;text-align:center}img{max-width:100%;max-height:4.6in}</style></head><body>${photos.map((f) => `<figure><img src="data:image/jpeg;base64,${readFileSync(f).toString('base64')}"><figcaption>${esc(basename(f))}</figcaption></figure>`).join('')}</body></html>`;

export async function buildPacket(designPath: string, out: string, proposalPath?: string, photos: string[] = [], today = new Date().toISOString().slice(0, 10)) {
  mkdirSync(out, { recursive: true });
  const raw = readFileSync(designPath);
  const p = normalize(JSON.parse(raw.toString('utf8')));
  const { chromium } = createRequire(resolve('package.json'))('playwright') as typeof import('playwright');
  const b = await chromium.launch();
  const files: { name: string; sha256: string; note: string }[] = [];
  const keep = (name: string, note: string) => files.push({ name, sha256: sha(readFileSync(`${out}/${name}`)), note });
  try {
    const page = await b.newPage();
    // Never reach the network: everything in the packet is in the files themselves
    await page.route('**/*', (r) => (/^(data|about|file):/.test(r.request().url()) ? r.continue() : r.abort()));
    const pdf = async (html: string, name: string, size?: { width: string; height: string }) => {
      await page.setContent(html, { waitUntil: 'load' });
      await page.pdf({ path: `${out}/${name}`, printBackground: true, preferCSSPageSize: !size, ...(size ?? {}) });
    };
    if (proposalPath) {
      copyFileSync(proposalPath, `${out}/1 Proposal v1 as sent.html`);
      if (sha(readFileSync(proposalPath)) !== sha(readFileSync(`${out}/1 Proposal v1 as sent.html`))) throw new Error('The proposal copy differs from the original.');
      keep('1 Proposal v1 as sent.html', 'The proposal as sent, byte for byte');
      await pdf(readFileSync(proposalPath, 'utf8'), '1 Proposal v1 as sent.pdf');
      keep('1 Proposal v1 as sent.pdf', 'The same, printed to PDF for offline viewing');
    }
    const d = drawingsOf(p);
    const sheets = customerSet(p, d);
    const P = d.paper === 'letter' ? { width: '11in', height: '8.5in' } : { width: '17in', height: '11in' };
    await pdf(setDocument(`${p.name} drawings`, sheets, d.paper), '2 Drawings.pdf', P);
    keep('2 Drawings.pdf', `The customer drawing set from the design (${sheets.length} sheets)`);
    await pdf(worksheetHtml(p, today), '3 Consultation worksheet.pdf');
    keep('3 Consultation worksheet.pdf', 'For notes with the Pencil');
    if (photos.length) { await pdf(photosHtml(photos), '4 Site photos.pdf'); keep('4 Site photos.pdf', 'Photos from the client folder'); }
  } finally { await b.close(); }
  writeFileSync(`${out}/Cabinet Studio design (as sent).json`, raw);
  keep('Cabinet Studio design (as sent).json', 'Backup of the design as it stood when the packet was made');
  if (sha(raw) !== sha(readFileSync(designPath))) throw new Error('The design file changed while the packet was made.');
  writeFileSync(`${out}/0 READ ME.txt`, [
    'Consultation packet', '',
    'Open these in the Files app on the iPad (download them for offline use first: long-press, "Download Now" / Make Available Offline).',
    '1 Proposal v1 as sent: the price and scope as issued. Read-only: don\'t edit or re-send.',
    '2 Drawings: the customer drawing set.',
    '3 Consultation worksheet: mark up with the Pencil (Files: tap the markup button), then save. Visit notes, selections, dimensions, utilities, site checklist, follow-ups.',
    '4 Site photos.', '',
    'Online, the Cabinet Studio Meeting screen takes notes, measurements, site checks and photos straight into the job. The design backup here keeps the version as sent.',
    'Changes discussed are notes for a revised proposal; the sent proposal and its price stay as they are.',
  ].join('\n'));
  writeFileSync(`${out}/manifest.json`, JSON.stringify({ madeOn: today, design: { sha256: sha(raw) }, proposal: proposalPath ? { sha256: sha(readFileSync(proposalPath)) } : null, files }, null, 1));
  return files;
}

if (process.argv[1]?.endsWith('consultation-packet.mjs') && process.argv[2]) {
  const [design, out, proposal, ...photos] = process.argv.slice(2);
  const files = await buildPacket(design, out, proposal || undefined, photos);
  console.log(files.map((f) => `${f.name}  ${f.note}`).join('\n'));
}
