// Design alternatives: named versions of the whole design inside one job ("Inset, painted" and
// "Overlay, stained"; "With the island" and "Without"). Like rooms, the one on screen lives in the
// project's own fields, so everything that prices, orders, cuts, draws and releases reads only it; the
// others wait, packed, in `alts`, and nothing reads them until one is switched to. An alternative is
// every room's walls and cabinets plus the job's construction standards, finishes and placed
// assemblies; the client, prices, quote settings, contract and portal are the job's and stay put.
import type { Project } from './types';
import { ROOM_KEYS } from './rooms';
import { uid } from './defaults';

/** What an alternative holds: every room, and the design-wide choices. */
export const ALT_KEYS = [...ROOM_KEYS, 'rooms', 'roomId', 'roomName', 'roomIndex', 'settings', 'finishes', 'assemblies', 'profiles', 'furniture', 'beds', 'cases'] as const;
export type AltKey = (typeof ALT_KEYS)[number];
export type AltTab = { id: string; name: string } & Partial<Pick<Project, AltKey>>;

export const activeAltId = (p: Project) => p.altId ?? 'alt-1';
export const activeAltName = (p: Project) => p.altName?.trim() || 'Design A';

/** Every alternative, in order, the one on screen marked. A job without alternatives has one. */
export function altTabs(p: Project): { id: string; name: string; active: boolean }[] {
  const others = p.alts ?? [];
  const at = Math.min(Math.max(0, p.altIndex ?? 0), others.length);
  const tabs = others.map((a) => ({ id: a.id, name: a.name, active: false }));
  tabs.splice(at, 0, { id: activeAltId(p), name: activeAltName(p), active: true });
  return tabs;
}

function pack(p: Project): AltTab {
  const t: AltTab = { id: activeAltId(p), name: activeAltName(p) };
  for (const k of ALT_KEYS) if (p[k] !== undefined) (t as Record<string, unknown>)[k] = structuredClone(p[k]);
  return t;
}

/** Put an alternative on screen; the one there goes back among the others. */
export function switchAlt(p: Project, id: string): Project {
  if (id === activeAltId(p)) return p;
  const tabs = altTabs(p);
  const target = (p.alts ?? []).find((a) => a.id === id);
  if (!target) return p;
  const others = tabs.map((t) => (t.active ? pack(p) : (p.alts ?? []).find((a) => a.id === t.id)!)).filter((a) => a.id !== id);
  const next: Project = { ...p, altId: target.id, altName: target.name, alts: others, altIndex: tabs.findIndex((t) => t.id === id) };
  for (const k of ALT_KEYS) (next as unknown as Record<string, unknown>)[k] = (target as Record<string, unknown>)[k];
  if (!next.cabinets) next.cabinets = [];
  return next;
}

/** A new alternative, a copy of the one on screen, put on screen. */
export function addAlt(p: Project, name: string): Project {
  const based: Project = { ...p, altId: activeAltId(p), altName: activeAltName(p), alts: p.alts ?? [] };
  const copy = { ...pack(based), id: uid('alt'), name: name.trim() || `Design ${String.fromCharCode(65 + (p.alts?.length ?? 0) + 1)}` };
  return switchAlt({ ...based, alts: [...(based.alts ?? []), copy] }, copy.id);
}

export function renameAlt(p: Project, id: string, name: string): Project {
  const n = name.trim();
  if (!n) return p;
  if (id === activeAltId(p)) return { ...p, altId: activeAltId(p), altName: n };
  return { ...p, alts: (p.alts ?? []).map((a) => (a.id === id ? { ...a, name: n } : a)) };
}

/** Drop an alternative. The one on screen is replaced by its neighbour; the last one can't go. */
export function removeAlt(p: Project, id: string): Project {
  const tabs = altTabs(p);
  if (tabs.length < 2) return p;
  if (id !== activeAltId(p)) return { ...p, alts: (p.alts ?? []).filter((a) => a.id !== id), altIndex: Math.max(0, (p.altIndex ?? 0) - (tabs.findIndex((t) => t.id === id) < tabs.findIndex((t) => t.active) ? 1 : 0)) };
  const i = tabs.findIndex((t) => t.id === id);
  const moved = switchAlt(p, (tabs[i + 1] ?? tabs[i - 1]).id);
  return { ...moved, alts: (moved.alts ?? []).filter((a) => a.id !== id) };
}

/** The alternative on screen, as a short record kept with an approval or a release. */
export const altRef = (p: Project) => (p.alts?.length ? { altId: activeAltId(p), altName: activeAltName(p) } : {});
