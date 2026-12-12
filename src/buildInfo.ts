// The build manifest (vite.config.ts): which commit, branch and channel produced this copy of the app,
// and when. The same manifest goes with every release, browser or desktop, so the owner can tell which
// version is open and whether it is the production release.
export interface BuildInfo { app: string; commit: string; short: string; branch: string; channel: 'development' | 'integration' | 'candidate' | 'production'; built: string; dirty: boolean }

declare const __BUILD_INFO__: BuildInfo;

// Node checks bundle the app's modules without Vite: they get a stand-in
export const BUILD: BuildInfo = typeof __BUILD_INFO__ !== 'undefined'
  ? __BUILD_INFO__
  : { app: 'Cabinet Studio', commit: 'unknown', short: 'dev', branch: 'unknown', channel: 'development', built: '', dirty: false };

export const channelLabel: Record<BuildInfo['channel'], string> = {
  development: 'Development build', integration: 'Integration build', candidate: 'Release candidate', production: 'Production release',
};

/** One line for the File menu and tooltips: "Release candidate · 8c679b6 · built 2026-12-12 18:40 UTC". */
export const buildLine = (b: BuildInfo = BUILD) =>
  `${channelLabel[b.channel]} · ${b.short}${b.dirty ? ' (uncommitted changes)' : ''}${b.built ? ` · built ${b.built}` : ''}`;
