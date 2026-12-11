// Consolidation (CS-660): where each property of an opening came from. An opening drawn by hand has no
// provenance (everything was entered). An opening created from a scan records, per property, whether it is a
// LiDAR estimate (position and size), the scan's classification (kind) or an assumption Cabinet Studio made
// because a scan can't see it (casing, door hand and swing). Editing a property makes it 'entered'. None of
// these is a field-verified measurement: those live in the job's release checks (release.measured), which a
// scan never fills in.

import type { Opening } from './types';

export type OpeningField = 'kind' | 'wall' | 'offset' | 'width' | 'height' | 'sill' | 'trim' | 'door';
export type Standing = 'estimated' | 'captured' | 'assumed' | 'entered';
export interface OpeningProvenance {
  source: 'scan';
  /** The ScanApplication that created it, and the captured feature. */
  application: string;
  featureID: string;
  fields: Partial<Record<OpeningField, Standing>>;
}

const FIELDS: OpeningField[] = ['kind', 'wall', 'offset', 'width', 'height', 'sill', 'trim', 'door'];

/** The provenance of an opening made from a scan. */
export function scannedOpening(kind: Opening['kind'], application: string, featureID: string): OpeningProvenance {
  return {
    source: 'scan', application, featureID,
    fields: { kind: 'captured', wall: 'captured', offset: 'estimated', width: 'estimated', height: 'estimated', sill: 'estimated', trim: 'assumed', ...(kind === 'door' ? { door: 'assumed' as const } : {}) },
  };
}

/** Apply an edit to an opening: whatever the edit sets is entered from then on. */
export function patchOpening(o: Opening, patch: Partial<Opening>): Opening {
  const next = { ...o, ...patch };
  if (!o.provenance) return next;
  const fields = { ...o.provenance.fields };
  for (const f of FIELDS) if (f in patch && JSON.stringify(patch[f]) !== JSON.stringify(o[f])) fields[f] = 'entered';
  return { ...next, provenance: { ...o.provenance, fields } };
}

const words: Record<Standing, string> = { estimated: 'scan estimate', captured: 'from the scan', assumed: 'assumed (the scan can’t see it)', entered: 'entered' };
const names: Record<OpeningField, string> = { kind: 'kind', wall: 'wall', offset: 'position', width: 'width', height: 'height', sill: 'sill', trim: 'casing', door: 'door hand and swing' };

/** One line for the inspector: what is still an estimate or an assumption. Empty when nothing is. */
export function provenanceNote(o: Opening): string {
  const p = o.provenance;
  if (!p) return '';
  const by: Partial<Record<Standing, string[]>> = {};
  for (const f of FIELDS) { const s = p.fields[f]; if (s && s !== 'entered' && s !== 'captured') (by[s] ??= []).push(names[f]); }
  const parts = (['estimated', 'assumed'] as Standing[]).filter((s) => by[s]?.length).map((s) => `${by[s]!.join(', ')}: ${words[s]}`);
  return parts.length ? `From a site scan. ${parts.join('. ')}. Not a field measurement: check on site before ordering.` : '';
}
