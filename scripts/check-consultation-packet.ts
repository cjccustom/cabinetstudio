// The consultation packet on fictional data only (the sample kitchen and a made-up proposal page):
// every file made, the sent proposal and the design copied byte for byte and left unchanged, the
// worksheet carrying the design's cabinets and the meeting checklist, no network.
//   npm run check:consultation-packet
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sampleProject } from '../src/model/defaults';
import { siteChecks } from '../src/model/meeting';
import { buildPacket } from './consultation-packet';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');

const dir = resolve('node_modules/.cache/consult-check');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const design = `${dir}/design.json`, proposal = `${dir}/proposal.html`, out = `${dir}/packet`;
writeFileSync(design, JSON.stringify({ ...sampleProject(), name: 'Fictional kitchen' }));
writeFileSync(proposal, '<!doctype html><html><head><title>Proposal</title><link rel="stylesheet" href="https://example.invalid/x.css"></head><body><h1>Fictional proposal v1</h1><p>Total $12,345</p></body></html>');
const before = [sha(design), sha(proposal)];
const files = await buildPacket(design, out, proposal, [], '2026-12-01');
const names = files.map((f) => f.name);
eq('every file made', ['1 Proposal v1 as sent.html', '1 Proposal v1 as sent.pdf', '2 Drawings.pdf', '3 Consultation worksheet.pdf', 'Cabinet Studio design (as sent).json'].every((n) => names.includes(n) && existsSync(`${out}/${n}`)) && existsSync(`${out}/0 READ ME.txt`), true);
eq('the sent proposal and the design copied byte for byte; the originals unchanged', `${sha(`${out}/1 Proposal v1 as sent.html`) === before[1]}|${sha(`${out}/Cabinet Studio design (as sent).json`) === before[0]}|${sha(design) === before[0] && sha(proposal) === before[1]}`, 'true|true|true');
const text = (f: string) => execFileSync('pdftotext', ['-layout', `${out}/${f}`, '-'], { encoding: 'utf8' });
const pages = (f: string) => Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [`${out}/${f}`], { encoding: 'utf8' }))![1]);
eq('the proposal PDF is the proposal, price as issued', /Fictional proposal v1[\s\S]*Total \$12,345/.test(text('1 Proposal v1 as sent.pdf')), true);
const ws = text('3 Consultation worksheet.pdf');
eq('the worksheet: read-only note, the design’s cabinets, every site check, utilities, follow-ups', `${/Read-only reference/.test(ws)}|${(ws.match(/\bBase\b|\bWall\b|\bTall\b/g) ?? []).length >= 11}|${siteChecks.flatMap((g) => g.items).every((i) => ws.replace(/\s+/g, ' ').includes(i.label))}|${/Utility locations/.test(ws)}|${/Follow-ups/.test(ws)}`, 'true|true|true|true|true');
eq('the drawings PDF has one page per sheet of the customer set', pages('2 Drawings.pdf') === files.find((f) => f.name === '2 Drawings.pdf')!.note.match(/(\d+) sheets/)!.map(Number)[1], true);
const man = JSON.parse(readFileSync(`${out}/manifest.json`, 'utf8'));
eq('the manifest records the hashes of the design and proposal as sent', `${man.design.sha256 === before[0]}|${man.proposal.sha256 === before[1]}`, 'true|true');
console.log(failed ? `${failed} of ${failed + passed} consultation packet checks FAILED` : `All ${passed} consultation packet checks passed`);
if (failed) process.exit(1);
