// W9 stages 4–5: the reference scan and field readings for the room on screen, for the Design panel and the
// overlay. Read-only and memory-only: from the exchange folder opened this session, through the room's binding.
import { useStore } from '../store';
import { useExchangeFlag } from '../exchange/flag';
import { activeRoomId } from '../model/rooms';
import { useConsult } from './consult';
import type { ReferenceOverlay, ScanRevision } from '../exchange/reference';
import type { FieldComparison, FieldObservation } from '../../vendor/mobile-exchange/scan-to-design/field-review.mjs';
import type { BoundPlace } from '../model/exchange';

export type ReferenceState =
  | { state: 'off' }
  | { state: 'unbound' }
  | { state: 'closed'; place: BoundPlace }
  | { state: 'unusable'; place: BoundPlace; reason: string }
  | { state: 'ready'; place: BoundPlace; revisions: ScanRevision[]; revision: ScanRevision | null; overlay: ReferenceOverlay | null;
      comparison: FieldComparison | null; readings: FieldObservation[]; error: string };

export function useReference(): ReferenceState {
  const on = useExchangeFlag((f) => f.on);
  const project = useStore((s) => s.project);
  const { ws, api, reference } = useConsult();
  if (!on) return { state: 'off' };
  const place = project.exchange?.rooms[activeRoomId(project)];
  if (!place) return { state: 'unbound' };
  if (!ws || !api) return { state: 'closed', place };
  if (ws.problems.length) return { state: 'unusable', place, reason: ws.problems[0] };
  if (ws.projectID !== project.projectId || project.exchange?.projectID !== ws.projectID) return { state: 'unusable', place, reason: 'The exchange folder open is for another project.' };
  try {
    const revisions = api.scanRevisions(ws, place);
    const revision = revisions.find((r) => r.revisionID === reference.revision) ?? revisions.filter((r) => r.latest).pop() ?? null;
    let overlay: ReferenceOverlay | null = null, comparison: FieldComparison | null = null, error = '';
    if (revision) {
      try {
        overlay = api.referenceOverlay(ws, revision, reference.align, project);
        comparison = api.compareReadings(ws, overlay);
      } catch (e) { error = (e as Error).message; }
    }
    const readings = comparison ? [] : api.fieldReadings(ws, place);
    return { state: 'ready', place, revisions, revision, overlay, comparison, readings, error };
  } catch (e) {
    return { state: 'unusable', place, reason: (e as Error).message };
  }
}
