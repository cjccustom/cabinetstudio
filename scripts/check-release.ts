// Production-release integrity (sprint CS-606, CS-608, CS-609). Each case is a fixture with an
// outcome stated here independently of the code under test: the release must be held, or must go.
// Every other prerequisite (deposit, field measurements, the client's approval of the current
// drawing set) is satisfied in simulation, so only the fault under test can hold it.
//   CS-606 hardware that can't work as drawn blocks the hardware order and the release; a part that's
//          only missing a price doesn't
//   CS-608 cases that occupy the same space block; end trim reaching a neighbor is a warning only
//   CS-609 the release follows the drawing set on the client's page now, not an older approval
// Fictional data only.   npm run check:release
import { cabinetFromPreset, presets, sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { blocking, designChecks } from '../src/model/validate';
import { hardwareOrder } from '../src/model/hardware';
import { drawingApproval, jobFieldChecks, recordClientApproval, releaseStatus } from '../src/model/release';
import { designFingerprint } from '../src/model/revisions';
import { addRoom, switchRoom, activeRoomId } from '../src/model/rooms';
import { addAlt, altTabs, switchAlt } from '../src/model/alternatives';
import { findIssues } from '../src/model/layout';
import { mudroom102, mudroom102Overlapping, multiRoom } from './review/samples';
import type { Cabinet, Project, WallId } from '../src/model/types';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };

const place = (list: [string, WallId, number, Partial<Cabinet>?][]): Cabinet[] => { const cabs: Cabinet[] = []; for (const [id, wall, off, patch] of list) cabs.push({ ...cabinetFromPreset(presets.find((x) => x.id === id)!, wall, off, cabs), ...(patch ?? {}) }); return cabs; };
const job = (room: Project['room'], cabinets: Cabinet[], settings: Partial<Project['settings']> = {}): Project => { const p = normalize(sampleProject()); return { ...p, room, cabinets, settings: { ...p.settings, ...settings } }; };

/** Every prerequisite but the design met: the deposit in, every measurement as drawn, drawing set `version` on the page and approved there for this revision. */
function ready(p: Project, version = 2, approvedVersion = version): Project {
  const measured: Record<string, number> = {};
  for (const c of jobFieldChecks(p)) measured[c.id] = c.design;
  const q: Project = { ...p, release: { depositDate: '2026-11-01', depositAmount: 100000, measured, accepted: {} } };
  const fp = designFingerprint(q);
  return { ...q, portal: { jobId: 'fixture', status: { drawings: { version, publishedAt: 2, title: 'Drawings' }, drawing_approvals: [{ version: approvedVersion, fingerprint: fp, name: 'Ann Example', at: 1 }] } } } as unknown as Project;
}
const blocks = (p: Project) => blocking(designChecks(p), 'orders');
const status = (p: Project) => releaseStatus(p, blocks(p).length);

// ---- CS-606: hardware that can't work as drawn ----
{
  const room = { width: 60, depth: 60, height: 96 };
  // Benchmark 01 as first published: frameless, with the shop's default Compact hinges. Expected: held.
  const bad = ready(job(room, place([['base-1dr2', 'back', 0]]), { construction: 'frameless' } as never));
  const hw = blocks(bad).filter((c) => c.area === 'hardware');
  eq('CS-606 benchmark 01 as published (frameless + Compact): one hardware block', hw.length, 1);
  eq('…naming the cabinet and the fix', /Compact hinges are face frame hinges; frameless doors need Clip Top/.test(hw[0]?.message ?? ''), true);
  eq('…the hardware order calls it incompatible, not unpriced', hardwareOrder(bad).problems.filter((x) => x.kind === 'incompatible').length, 1);
  eq('…the release is held, and only for the design (deposit, measurements and approval are met)', status(bad).waiting.join('|'), '1 design problem that block ordering');
  eq('…not ready', status(bad).ready, false);
  // Benchmark 01 corrected: Clip Top. Expected: releases.
  const good = ready(job(room, place([['base-1dr2', 'back', 0]]), { construction: 'frameless', hingeType: 'cliptop' } as never));
  eq('CS-606 benchmark 01 corrected (frameless + Clip Top): no blocks', blocks(good).length, 0);
  eq('…no hardware problems at all', hardwareOrder(good).problems.length, 0);
  eq('…hinges ordered (Clip Top and 0 mm plates)', hardwareOrder(good).lines.filter((l) => l.group === 'hinges').length, 2);
  eq('…ready to release', status(good).ready, true);

  // An actual missing price: face frame Compact hinges at an overlay with no Compact hinge in the list. Expected: not a block.
  const unpriced = ready(job(room, place([['base-1dr2', 'back', 0]]), { doorOverlay: 0.6 } as never));
  const pr = hardwareOrder(unpriced).problems;
  eq('CS-606 missing price: said as unpriced, not incompatible', `${pr.filter((x) => x.kind === 'unpriced').length}|${pr.filter((x) => x.kind === 'incompatible').length}`, '1|0');
  eq('…and it doesn’t block ordering or the release', `${blocks(unpriced).length}|${status(unpriced).ready}`, '0|true');

  // Another room: the room on screen is fine, the second room's cabinet is overridden to Compact on frameless. Expected: held.
  let multi = job(room, place([['base-1dr2', 'back', 0]]), { construction: 'frameless', hingeType: 'cliptop' } as never);
  const first = activeRoomId(multi);
  multi = addRoom(multi, 'Laundry', { width: 60, depth: 60, height: 96 });
  multi = { ...multi, cabinets: place([['base-door', 'back', 0, { overrides: { hingeType: 'compact' } } as never]]) };
  multi = ready(switchRoom(multi, first));
  const mh = blocks(multi).filter((c) => c.area === 'hardware');
  eq('CS-606 another room’s incompatible hinge: blocks from the room not on screen', mh.length, 1);
  eq('…ready', status(multi).ready, false);

  // Alternatives: only a non-active design has Compact on frameless. Expected: the active one releases; switching holds it.
  let alts = job(room, place([['base-1dr2', 'back', 0]]), { construction: 'frameless', hingeType: 'cliptop' } as never);
  const A = altTabs(alts)[0].id;
  alts = addAlt(alts, 'Design B');
  alts = { ...alts, cabinets: alts.cabinets.map((c) => ({ ...c, overrides: { ...c.overrides, hingeType: 'compact' } } as Cabinet)) };
  const onA = ready(switchAlt(alts, A));
  eq('CS-606 alternatives: a fault only in the other design doesn’t hold the one on screen', `${blocks(onA).length}|${status(onA).ready}`, '0|true');
  const onB = ready(alts);
  eq('…switch to it, and it does', `${blocks(onB).filter((c) => c.area === 'hardware').length}|${status(onB).ready}`, '1|false');
}

// ---- CS-608: cases occupying the same space ----
{
  const room = { width: 102, depth: 72, height: 96 };
  const neg = ready(job(room, mudroom102Overlapping()));
  const coll = blocks(neg).filter((c) => /collides with/.test(c.message));
  // The 48" benches at 18 and 54 overlap each other (18–66 vs 54–102) and the locker at 84; the 48" cubbies at 18 and 54 overlap each other
  eq('CS-608 benchmark 04 as published: four collisions block', coll.length, 4);
  eq('…bench and bench, bench and locker, cubby and cubby (each pair once)', coll.map((c) => c.message.split(':')[0].split(' collides with ').sort().join('/')).sort().join('; '), 'B1/B2; B2/T2; T2/W2; W1/W2');
  eq('…the release is held', status(neg).ready, false);
  const pos = ready(job(room, mudroom102()));
  eq('CS-608 benchmark 04 corrected (18 + 33 + 33 + 18 = 102): no collisions, nothing past the wall', designChecks(pos).filter((c) => /collides|overlaps|runs past the end/.test(c.message)).length, 0);
  eq('…cases end to end across the wall', mudroom102().filter((c) => c.kind !== 'wall').map((c) => `${c.offset}-${c.offset + c.width}`).join(','), '0-18,18-51,51-84,84-102');
  eq('…cubbies over the benches', mudroom102().filter((c) => c.kind === 'wall').map((c) => `${c.offset}-${c.offset + c.width}`).join(','), '18-51,51-84');
  eq('…ready to release', status(pos).ready, true);

  // Sample 10: its mudroom as published (96" wall) and corrected (18 + 30 + 30 + 18)
  const s10neg = designChecks(multiRoom(true)).filter((c) => c.level === 'block' && c.room === 'Mudroom' && /collides with/.test(c.message));
  eq('CS-608 sample 10 as published: the mudroom collisions block', s10neg.length, 4);
  const s10 = designChecks(multiRoom()).filter((c) => c.room === 'Mudroom' && /collides|overlaps|end trim|runs past the end/.test(c.message));
  eq('CS-608 sample 10 corrected: the mudroom is clear', s10.length, 0);

  // Intentional trim intersection: two bases with a 1/4" gap; the left one's flush end panel reaches past its frame into the gap and the neighbor. Expected: a warning to review, not a block.
  const trimRoom = { width: 96, depth: 60, height: 96 };
  const trim = place([['base-door', 'back', 0, { rightPanel: 'flush' } as never], ['base-door', 'back', 0]]);
  trim[1] = { ...trim[1], offset: trim[0].width + 0.25 };
  const s = normalize(sampleProject()).settings;
  const iss = findIssues(trimRoom, trim, s).filter((i) => !i.echo);
  const reach = iss.filter((i) => /end trim/.test(i.message));
  eq('CS-608 trim only: reported for review', reach.length, 1);
  eq('…as a warning, not a block', reach[0]?.level, undefined);
  const tp = ready(job(trimRoom, trim));
  eq('…it doesn’t block ordering or the release', `${blocks(tp).filter((c) => /end trim|collides/.test(c.message)).length}|${designChecks(tp).filter((c) => c.level === 'warn' && /end trim/.test(c.message)).length}`, '0|1');
}

// ---- CS-609: the release follows the drawing set on the client's page now ----
{
  const p = job({ width: 60, depth: 60, height: 96 }, place([['base-1dr2', 'back', 0]]));
  const fp = designFingerprint(ready(p));
  // Drawing set 1 approved; set 2 published from the same design (same fingerprint). Expected: held.
  const stale = ready(p, 2, 1);
  eq('CS-609 an approval of set 1 doesn’t authorize set 2, even with the same design fingerprint', drawingApproval(stale).ok, false);
  eq('…it says which set needs approving and why', /approval of drawing set version 2 \(they approved version 1; a newer set has been published since\)/.test(drawingApproval(stale).problem), true);
  eq('…the release is held only for that', status(stale).waiting.length, 1);
  const current = ready(p, 2, 2);
  eq('CS-609 an approval of the set on the page now, for this revision: releases', `${drawingApproval(current).ok}|${status(current).ready}`, 'true|true');
  eq('…a current-set approval of another revision doesn’t', drawingApproval({ ...current, portal: { ...current.portal!, status: { ...current.portal!.status!, drawing_approvals: [{ version: 2, fingerprint: 'other', name: 'A', at: 1 }] } } } as Project).ok, false);

  // Manual approvals (on paper, in person): tied to the revision and the drawing set on the page when recorded
  const noApproval = { ...stale, portal: { ...stale.portal!, status: { ...stale.portal!.status!, drawing_approvals: [] } } } as Project;
  const paper = recordClientApproval(noApproval, { at: 10, by: ' Ann Example ', how: 'on paper', document: 'signed drawing set' });
  eq('CS-609 manual: records the revision, the set on the page and the document', `${paper.release!.clientApproval!.fingerprint === fp}|${paper.release!.clientApproval!.drawingVersion}|${paper.release!.clientApproval!.document}|${paper.release!.clientApproval!.by}`, 'true|2|signed drawing set|Ann Example');
  eq('…it authorizes the set it names', `${drawingApproval(paper).ok}|${status(paper).ready}`, 'true|true');
  eq('…and says what was approved', drawingApproval(paper).by, 'approved on paper by Ann Example (drawing set version 2, signed drawing set)');
  const newer = { ...paper, portal: { ...paper.portal!, status: { ...paper.portal!.status!, drawings: { version: 3, publishedAt: 3, title: 'Drawings' } } } } as Project;
  eq('CS-609 manual: a newer set published after it needs a new approval', drawingApproval(newer).ok, false);
  eq('…said as a newer set', /drawing set version 3 .*on paper, drawing set version 2/.test(drawingApproval(newer).problem), true);
  const again = recordClientApproval(newer, { at: 20, by: 'Ann Example', how: 'in person' });
  eq('…a second approval authorizes it, and the first is kept in the history', `${drawingApproval(again).ok}|${again.release!.clientApprovalHistory!.map((m) => `${m.at}:v${m.drawingVersion}`).join(',')}`, 'true|10:v2,20:v3');
  const legacy = { ...noApproval, release: { ...noApproval.release!, clientApproval: { at: 1, by: 'A', how: 'on paper', fingerprint: fp } } } as Project;
  eq('CS-609 manual: an approval recorded before sets were tracked doesn’t authorize a published set', drawingApproval(legacy).ok, false);
  const before = recordClientApproval(p, { at: 5, by: 'Ann Example', how: 'in person' });
  eq('CS-609 manual: no set published yet: the approval stands, with no set version', `${drawingApproval(before).ok}|${before.release!.clientApproval!.drawingVersion}`, 'true|undefined');
  const changed = { ...paper, cabinets: paper.cabinets.map((c) => ({ ...c, width: c.width + 3 })) };
  eq('CS-609 manual: a design changed after it is held again', drawingApproval(changed).ok, false);
}

console.log(`check:release ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
