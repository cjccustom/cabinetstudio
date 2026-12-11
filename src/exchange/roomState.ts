// W9 stage 6, step 1: revision-based conflict protection for applying a scan to the design.
//
// A room's state is digested over everything that defines its geometry and what stands in it: the room's
// own fields (walls and ceiling with slopes, cabinets, panels, openings, trim, wall finishes, lights, floor,
// ceiling, ladder, TVs, details, drawings, cabinet lighting), the construction settings that size cabinets,
// and which job and room it is. Any edit to any of them, in this window or another, gives another digest.
// A preview records the digest it was made from; applying it is refused unless the room still has exactly
// that digest, the job is the same one, its binding to the exchange location is sound (not retired,
// malformed, duplicated or under the temporary room id), the authority and project agree, the exchange folder
// open is the one the preview came from, and this window isn't holding changes another window saved over.
import { digestJSON } from '../../vendor/mobile-exchange/scan-to-design/room-proposal.mjs';
import { activeRoomId, ROOM_KEYS, roomTabs } from '../model/rooms';
import { AUTHORITY, checkBinding, PLACEHOLDER_ROOM, sameLocation, validateRegistry, validLocation, type Location, type Registry } from '../model/exchange';
import type { Project } from '../model/types';
import type { ExchangeWorkspace } from './port';
import { currentGeneration } from './port';

/** The room's state as digested: its fields (on screen or packed in `rooms`), the shop's construction settings, the job and room ids. */
export function roomState(p: Project, roomId: string): Record<string, unknown> | null {
  const active = roomId === activeRoomId(p);
  const src = (active ? p : (p.rooms ?? []).find((r) => r.id === roomId)) as Record<string, unknown> | undefined;
  if (!src) return null;
  const fields = Object.fromEntries(ROOM_KEYS.map((k) => [k, src[k] ?? null]));
  return { projectId: p.projectId ?? null, roomId, settings: p.settings ?? null, ...fields };
}

/** The room's revision: `room-state-` and a SHA-256 over roomState (Codex's ID rules, so it is the design revision Codex checks). */
export function roomStateDigest(p: Project, roomId: string): string | null {
  const s = roomState(p, roomId);
  return s ? `room-state-${digestJSON(s)}` : null;
}

/** For creating a room: the job's room list and bindings (a room added or bound elsewhere changes it). */
export function jobRoomsDigest(p: Project): string {
  return `job-rooms-${digestJSON({ projectId: p.projectId ?? null, rooms: roomTabs(p).map((t) => t.id), bound: p.exchange?.rooms ?? {} })}`;
}

/** The registry the workspace opened with (validated when opened; checked again here). */
export const registryOf = (ws: ExchangeWorkspace): Registry => ({ projectID: ws.projectID, authority: AUTHORITY, locations: ws.locations });

export interface GuardInput {
  project: Project;
  ws: ExchangeWorkspace;
  location: Location;
  /** Updating: the room; creating: null. */
  roomId: string | null;
  /** The state the preview was made from: roomStateDigest (update) or jobRoomsDigest (create). */
  base: string;
  /** The folder opening the preview came from. */
  generation: number;
  /** Codex's action digest, refused if this job already applied it. */
  actionSHA256?: string;
  /** This window couldn't save because another window saved first (store.savesBlocked). */
  savesBlocked?: boolean;
}

/** Why a scan can't be applied to the job as it is now; empty when it can. */
export function guardApplication(g: GuardInput): string[] {
  const { project: p, ws, location } = g;
  const out: string[] = [];
  if (g.savesBlocked) out.push('Another window saved this design after this one: choose which version to keep before applying a scan.');
  if (ws.problems.length || g.generation !== ws.generation || ws.generation !== currentGeneration()) out.push('The exchange folder was opened again or has problems: make the preview again.');
  if (!p.projectId || p.projectId !== ws.projectID) out.push('This job isn’t the exchange project the scan belongs to.');
  const reg = registryOf(ws);
  const bad = validateRegistry(reg);
  if (bad.length) out.push(...bad.map((m) => `Exchange registry: ${m}`));
  if (out.length) return out;
  if (p.exchange && (p.exchange.authority !== AUTHORITY || p.exchange.projectID !== ws.projectID)) out.push('This job is bound to another exchange authority or project.');
  if (!validLocation(location)) out.push('The scan’s location is malformed.');
  const listed = ws.locations.find((r) => sameLocation(r.location, location));
  if (!listed) out.push('The scan’s location isn’t in the exchange registry.');
  else if (listed.retired) out.push(`${listed.roomName} is retired in the exchange; the scan can’t be applied to it.`);
  // Every binding of the job must agree with the registry, not only this room's (a duplicate elsewhere means
  // the same place is two rooms; a retired or unknown one means the job's map of the site is out of date)
  const issues = checkBinding(p, reg).filter((i) => i.kind !== 'renamed');
  out.push(...issues.map((i) => i.message));
  const boundHere = Object.entries(p.exchange?.rooms ?? {}).filter(([, b]) => sameLocation(b, location));
  if (g.roomId) {
    if (g.roomId === PLACEHOLDER_ROOM) out.push('The room has no permanent id yet: bind it to its location first.');
    if (g.roomId !== activeRoomId(p)) out.push('The room the preview was made for isn’t on screen any more.');
    const b = p.exchange?.rooms[g.roomId];
    if (!b) out.push('The room isn’t bound to an exchange location.');
    else if (!sameLocation(b, location)) out.push('The room is bound to a different location than the scan’s.');
    if (boundHere.length > 1) out.push('More than one room of this job is bound to the scan’s location.');
    if (roomStateDigest(p, g.roomId) !== g.base) out.push('The room has changed since the preview (in this window or another): make the preview again.');
  } else {
    if (boundHere.length) out.push('A room of this job is already bound to the scan’s location: update that room instead of creating one.');
    if (jobRoomsDigest(p) !== g.base) out.push('The job’s rooms have changed since the preview: make the preview again.');
  }
  if (g.actionSHA256 && (p.exchange?.applications ?? []).some((a) => a.actionSHA256 === g.actionSHA256)) out.push('This scan application has already been applied to the job.');
  return [...new Set(out)];
}
