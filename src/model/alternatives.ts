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
/**
 * The estimating choices that belong to an alternative, not the job: the finisher's and electrician's
 * prices and how painting is priced, allowances, hours and costs set by hand, prices set on lines,
 * extras, scope wording and the final adjustment. The shop's rates, method, markup, workload, labor
 * standards, payment schedule and supplies stay the job's, shared by every alternative.
 */
export const ALT_QUOTE_KEYS = ['painter', 'painterMarkup', 'electrician', 'electricianMarkup', 'electricianScope', 'paintMode', 'paintCost', 'paintPerFront', 'paintPerSqFt', 'paintPerInteriorSqFt', 'paintAllowance', 'paintPerExtraColor', 'paintWhen', 'stainCoat', 'finishingText', 'paintLabel', 'lineLabels', 'linePrices', 'lineBase', 'scopeText', 'scopeExtra', 'extras', 'interiorRates', 'hourOverrides', 'costOverrides', 'excludedLines', 'customerSupplied', 'noCostLines', 'adjustment', 'height'] as const;
type AltQuote = Partial<Pick<NonNullable<Project['quote']>, (typeof ALT_QUOTE_KEYS)[number]>>;
export type AltTab = { id: string; name: string; /** Its own estimating choices (see ALT_QUOTE_KEYS); absent on alternatives made before they were kept apart, which take the job's. */ quote?: AltQuote } & Partial<Pick<Project, AltKey>>;

const pickQuote = (q: Project['quote']): AltQuote => { const out: Record<string, unknown> = {}; for (const k of ALT_QUOTE_KEYS) if (q && (q as Record<string, unknown>)[k] !== undefined) out[k] = structuredClone((q as Record<string, unknown>)[k]); return out as AltQuote; };
/** The job's quote with an alternative's own estimating choices in place of the ones on screen. */
const withAltQuote = (q: Project['quote'], alt: AltQuote | undefined): Project['quote'] => {
  if (!alt || !q) return q;
  const base: Record<string, unknown> = { ...q };
  for (const k of ALT_QUOTE_KEYS) delete base[k];
  return { ...base, ...alt } as Project['quote'];
};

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
  const t: AltTab = { id: activeAltId(p), name: activeAltName(p), quote: pickQuote(p.quote) };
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
  // Its own estimating choices come with it (one made before they were kept apart keeps the job's)
  next.quote = withAltQuote(p.quote, target.quote);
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

/** The alternatives the client may see: the one design when there's only one; otherwise only those the owner cleared. */
export function clientAltIds(p: Project): string[] {
  const tabs = altTabs(p);
  if (tabs.length < 2) return tabs.map((t) => t.id);
  return tabs.filter((t) => (p.clientAlts ?? []).includes(t.id)).map((t) => t.id);
}
