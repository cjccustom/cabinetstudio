import { inspect, validateReturnAgainst } from '../adapter.mjs';
import { requireDigest, requireID, requireValue } from './roomplan.mjs';
import { digestJSON } from './room-proposal.mjs';

const subjects = ['width', 'depth', 'height'];

export const measurementScope = source => ({
  project: source.project, location: source.location,
  issuedRevisionID: source.issuedRevisionID, issuedFingerprint: source.issuedFingerprint,
});

/** Use returns selected in the approved archive. Legacy provenance labels alone are never field evidence. */
export function readFieldObservations(issuedFile, returnFiles, location) {
  const issued = inspect(issuedFile);
  const results = new Map();
  for (const file of returnFiles) {
    const returned = inspect(file);
    const { manifest } = returned;
    validateReturnAgainst(issued, manifest);
    requireValue(manifest.direction === 'visitReturn' &&
      manifest.issuedFingerprint === issued.fingerprint, 'Field records require an exact issued visit return');
    const scope = measurementScope({
      project: manifest.project, location, issuedRevisionID: manifest.projectRevisionID,
      issuedFingerprint: issued.fingerprint,
    });
    for (const visit of manifest.visits) {
      for (const row of visit.measurements) {
        if (!row.fieldObservation || digestJSON(row.location) !== digestJSON(location)) continue;
        const record = { visitRevisionID: visit.revisionID, measurementID: row.id, returnFingerprint: returned.fingerprint };
        const id = digestJSON([visit.revisionID, row.id]);
        requireValue(!results.has(id) || results.get(id).record.returnFingerprint === returned.fingerprint,
          'Conflicting archives for one field observation');
        results.set(id, { id, scope, record, unit: row.unit, value: row.value, ...row.fieldObservation });
      }
    }
  }
  return [...results.values()];
}

function comparedObservation(observation, scope) {
  const { id, record, subject, standing, value, unit, instrument, observer, verifiedAt, reference } = observation;
  requireValue(digestJSON(observation.scope) === digestJSON(scope), 'Field measurement is for a different issued room');
  requireID(record?.visitRevisionID, 'visit measurement revision');
  requireID(record.measurementID, 'measurement ID');
  requireDigest(record.returnFingerprint, 'visit return fingerprint');
  requireValue(id === digestJSON([record.visitRevisionID, record.measurementID]) &&
    subjects.includes(subject) && Number.isFinite(value) && value > 0 && ['in', 'mm'].includes(unit) &&
    ['manual', 'verified'].includes(standing) && ['tape', 'laser'].includes(instrument) &&
    typeof reference === 'string' && reference.trim() && typeof observer === 'string',
  'Invalid structured field measurement');
  requireValue(standing === 'manual' ? verifiedAt == null
    : observer.trim() && typeof verifiedAt === 'string' && Number.isFinite(Date.parse(verifiedAt)),
  'Field verification requires an observer and time');
  return {
    id, record, subject, standing, value, unit, valueInches: unit === 'mm' ? value / 25.4 : value,
    instrument, observer, verifiedAt: verifiedAt ?? null, reference,
  };
}

// Only ignore floating point conversion noise. There is no fit or manufacturing tolerance here.
const different = (a, b) => Math.abs(a - b) > Number.EPSILON * 4 * Math.max(Math.abs(a), Math.abs(b));

export function compareFieldMeasurements(proposal, observations) {
  const scope = measurementScope(proposal.source);
  const records = observations.map(observation => comparedObservation(observation, scope))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  requireValue(new Set(records.map(row => row.id)).size === records.length, 'Duplicate field measurement');
  const rows = subjects.map(subject => {
    const dimension = proposal.dimensions.find(item => item.subject === subject);
    const estimate = dimension?.estimate ?? null;
    const field = records.filter(row => row.subject === subject).map(row => ({
      ...row, deltaFromScanInches: estimate == null ? null : row.valueInches - estimate.valueInches,
    }));
    const verified = field.filter(row => row.standing === 'verified');
    return { subject, currentInches: dimension?.currentInches ?? null, estimate, field,
      scanDisagreement: estimate != null && verified.some(row => different(row.valueInches, estimate.valueInches)),
      verifiedDisagreement: verified.some(row => different(row.valueInches, verified[0].valueInches)),
    };
  });
  const comparison = { proposalSHA256: proposal.proposalSHA256, scope, rows };
  return { ...comparison, comparisonSHA256: digestJSON(comparison) };
}

export function resolveFieldMeasurements(comparison, choices, currentRoom) {
  requireValue(choices?.comparisonSHA256 === comparison.comparisonSHA256 &&
    Array.isArray(choices.entries) && choices.entries.length === subjects.length, 'Field comparison changed since review');
  const resolved = subjects.map(subject => {
    const row = comparison.rows.find(item => item.subject === subject);
    const matches = choices.entries.filter(choice => choice.subject === subject);
    requireValue(matches.length === 1, 'Select one decision for each room dimension');
    const choice = matches[0];
    const reason = choice.reason?.trim();
    requireValue((!row.scanDisagreement && !row.verifiedDisagreement) ||
      (reason && reason.length <= 512), 'Explain each measurement disagreement before resolving it');
    if (choice.action === 'keep-design') return { subject, action: choice.action, valueInches: currentRoom[subject], reason: reason ?? null };
    const field = row.field.find(item => item.id === choice.observationID && item.standing === 'verified');
    requireValue(choice.action === 'use-verified' && field && reason && reason.length <= 512,
      'Select an exact field-verified reading and explain the choice');
    return {
      subject, action: choice.action, valueInches: field.valueInches, observation: field, reason,
    };
  });
  return resolved;
}
