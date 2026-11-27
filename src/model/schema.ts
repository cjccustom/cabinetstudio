// The design file's schema version, and what each one changed. normalize() (store.ts) brings any older
// file up to date as it's opened; nothing is rewritten in Dropbox until the design is saved.
//   1  placeholder construction standards (the shop's own weren't in the file)
//   2  the shop's construction standards saved with the design
//   3  rooms; release OKs that keep the numbers they were given against; design fingerprints kept
//      with published proposals, drawing sets and releases
//   4  a permanent project id; the estimate frozen when sold; sales and production status; the job's
//      history; client decisions; each alternative's own estimating choices; the payment schedule kept
//      with each published proposal. All additions: older files open as they were, nothing rewritten
// A file from a newer Cabinet Studio (after an update is rolled back, or opened on a device still
// running an older copy) keeps its version number and says so, so saving it here doesn't quietly
// pass for the newer format.
export const SCHEMA_VERSION = 4;

/** The version a file says it is (files before versions were written are 1). */
export const fileVersion = (p: { version?: unknown }) => (typeof p.version === 'number' && Number.isFinite(p.version) ? p.version : 1);

/** Saved by a newer Cabinet Studio than this one: some of what it holds may not be understood here. */
export const fromNewerApp = (p: { version?: unknown }) => fileVersion(p) > SCHEMA_VERSION;
