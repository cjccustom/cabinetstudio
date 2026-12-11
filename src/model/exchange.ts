// W9 stage 2: room identity binding with the mobile exchange (owner decision 1).
//
// The exchange registry (identity.json in Cabinet Studio Exchange's workspace, Codex's workspace-identity.mjs)
// is the authority for where a room is: each location is a tuple of opaque IDs {propertyID, floorID, roomID}
// with the names people read. The desktop does not mint or derive any of those IDs. It keeps, in the
// project file, which of its rooms is which registry location: the tuple copied verbatim, with the names as
// they were when bound, so a file carried to another computer still knows. Every time the workspace is opened
// the binding is checked against the registry again (checkBinding), and the registry wins.
//
// Binding is explicit: a person picks the location for each room. Names only suggest (suggestLocation).
// Pure data, no exchange code: the model checks run it without the browser port.
import type { Project } from './types';
import { activeRoomId, roomTabs } from './rooms';

export interface Location { propertyID: string; floorID: string; roomID: string }
/** A registry room as identity.json has it (Codex's shape). */
export interface RegistryRoom { propertyName: string; floorName: string; roomName: string; location: Location; retired?: boolean }
export interface Registry { projectID?: string; authority?: string; locations: RegistryRoom[] }

/** What the project file keeps for one desktop room: the registry's tuple, verbatim, and its names when bound. */
export interface BoundPlace extends Location { propertyName: string; floorName: string; roomName: string; boundAt: string }
export interface ExchangeBinding {
  /** The exchange's authority and project ID for this job (the registry's; projectID is the design's projectId). */
  authority: string;
  projectID: string;
  /** Desktop room id → the location it is. */
  rooms: Record<string, BoundPlace>;
}

export const ID = /^[A-Za-z0-9._:-]{1,128}$/;
export const sameLocation = (a: Location, b: Location) => a.propertyID === b.propertyID && a.floorID === b.floorID && a.roomID === b.roomID;
const key = (l: Location) => `${l.propertyID}/${l.floorID}/${l.roomID}`;

export type BindingIssue =
  | { kind: 'project'; message: string }
  | { kind: 'unknown' | 'retired' | 'duplicate' | 'renamed' | 'orphan'; roomId: string; message: string };

/** Is this a well-formed location, in Codex's token rules? */
export function validLocation(l: unknown): l is Location {
  const v = l as Location;
  return !!v && [v.propertyID, v.floorID, v.roomID].every((x) => typeof x === 'string' && ID.test(x));
}

/**
 * Bind a desktop room to a registry location. Refused (with the reason) when the registry belongs to another
 * project, the location is retired or malformed, or another room of this job already is that location.
 */
export function bindRoom(p: Project, roomId: string, registry: Registry, place: RegistryRoom, at = new Date().toISOString()): { project: Project } | { error: string } {
  if (!p.projectId) return { error: 'Save the job first: it needs its permanent project ID.' };
  if (!registry.projectID || registry.projectID !== p.projectId) return { error: 'This exchange workspace belongs to another project.' };
  if (!roomTabs(p).some((t) => t.id === roomId)) return { error: 'That room is not in this job.' };
  if (!validLocation(place.location)) return { error: 'That location is not a valid exchange location.' };
  const listed = registry.locations.find((r) => sameLocation(r.location, place.location));
  if (!listed) return { error: 'That location is not in the exchange registry.' };
  if (listed.retired) return { error: 'That location is retired in the exchange; pick its current one.' };
  const taken = Object.entries(p.exchange?.rooms ?? {}).find(([id, b]) => id !== roomId && sameLocation(b, listed.location));
  if (taken) return { error: `Another room of this job is already ${listed.roomName}.` };
  // A one-room job reports 'room-1' until it has a stored id; store it so the binding's key never moves
  const base: Project = p.roomId || roomId !== activeRoomId(p) ? p : { ...p, roomId };
  const bound: BoundPlace = { ...listed.location, propertyName: listed.propertyName, floorName: listed.floorName, roomName: listed.roomName, boundAt: at };
  return { project: { ...base, exchange: { authority: registry.authority ?? p.exchange?.authority ?? '', projectID: registry.projectID, rooms: { ...(p.exchange?.rooms ?? {}), [roomId]: bound } } } };
}

export function unbindRoom(p: Project, roomId: string): Project {
  if (!p.exchange?.rooms[roomId]) return p;
  const rooms = { ...p.exchange.rooms };
  delete rooms[roomId];
  return { ...p, exchange: Object.keys(rooms).length ? { ...p.exchange, rooms } : undefined };
}

/** Check the file's binding against the registry (the authority). An empty list means it agrees. */
export function checkBinding(p: Project, registry: Registry): BindingIssue[] {
  const b = p.exchange;
  if (!b) return [];
  const out: BindingIssue[] = [];
  if (registry.projectID !== b.projectID || (registry.authority && registry.authority !== b.authority)) out.push({ kind: 'project', message: 'This job is bound to a different exchange project than the workspace opened.' });
  if (b.projectID !== p.projectId) out.push({ kind: 'project', message: 'The binding names another design (its project ID differs from this job’s).' });
  const rooms = new Set(roomTabs(p).map((t) => t.id));
  const seen = new Map<string, string>();
  for (const [roomId, place] of Object.entries(b.rooms)) {
    const listed = registry.locations.find((r) => sameLocation(r.location, place));
    if (!rooms.has(roomId)) out.push({ kind: 'orphan', roomId, message: `A room that is no longer in this job is still bound to ${place.roomName}.` });
    if (!validLocation(place) || !listed) out.push({ kind: 'unknown', roomId, message: `${place.roomName} is not in the exchange registry.` });
    else if (listed.retired) {
      const now = currentLocation(registry, place);
      out.push({ kind: 'retired', roomId, message: `${place.roomName} (${place.floorName}) was moved in the exchange${now ? ` to ${now.propertyName} › ${now.floorName} › ${now.roomName}` : ''}; bind the room to its current location.` });
    }
    else if (listed.propertyName !== place.propertyName || listed.floorName !== place.floorName || listed.roomName !== place.roomName)
      out.push({ kind: 'renamed', roomId, message: `Renamed in the exchange: now ${listed.propertyName} › ${listed.floorName} › ${listed.roomName}.` });
    const k = key(place);
    if (seen.has(k)) out.push({ kind: 'duplicate', roomId, message: `Two rooms of this job are bound to ${place.roomName}.` });
    seen.set(k, roomId);
  }
  return out;
}

/** Take the registry's current names for every bound room (the IDs never change). */
export function refreshNames(p: Project, registry: Registry): Project {
  if (!p.exchange) return p;
  let changed = false;
  const rooms = Object.fromEntries(Object.entries(p.exchange.rooms).map(([id, b]) => {
    const r = registry.locations.find((x) => sameLocation(x.location, b) && !x.retired);
    if (!r || (r.propertyName === b.propertyName && r.floorName === b.floorName && r.roomName === b.roomName)) return [id, b];
    changed = true;
    return [id, { ...b, propertyName: r.propertyName, floorName: r.floorName, roomName: r.roomName }];
  }));
  return changed ? { ...p, exchange: { ...p.exchange, rooms } } : p;
}

/** Where a retired location's room is now: Codex keeps a moved room's roomID and retires the old tuple, so its
 *  one active location with the same roomID. Offered to the person; never applied on its own. */
export function currentLocation(registry: Registry, l: Location): RegistryRoom | undefined {
  const active = registry.locations.filter((r) => !r.retired && r.location.roomID === l.roomID);
  return active.length === 1 ? active[0] : undefined;
}

/** A suggestion only: the active location whose room name matches this room's name (ignoring case), if exactly one does. */
export function suggestLocation(roomName: string, registry: Registry, taken: Location[] = []): RegistryRoom | undefined {
  const n = roomName.trim().toLowerCase();
  const hits = registry.locations.filter((r) => !r.retired && r.roomName.trim().toLowerCase() === n && !taken.some((t) => sameLocation(t, r.location)));
  return hits.length === 1 ? hits[0] : undefined;
}

/** The property and floor a desktop room is bound to, for the outline (grouped by ID, labelled by name). */
export function placeOf(p: Project, roomId: string): { property?: { id: string; name: string }; floor?: { id: string; name: string } } {
  const b = p.exchange?.rooms[roomId];
  if (!b) return {};
  return { property: { id: b.propertyID, name: b.propertyName }, floor: { id: `${b.propertyID}/${b.floorID}`, name: b.floorName } };
}
