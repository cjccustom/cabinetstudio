// Whether this browser can draw in 3D (WebGL), and why not when it can't. Cabinet Studio needs 3D only
// for the 3D views and photo renders: plans, elevations, drawings, quotes, furniture engineering, the
// portal and the business tabs all work without it. When WebGL can't start (turned off, blocked, an
// old or remote browser, a lost GPU), or a review build turns it off, the 3D views show a 2D drawing
// instead and say why, and nothing else is held up.
//
// Forced off by: the review build (window.__CS_GRAPHICS__ = '2d'), ?graphics=2d on the address, or
// localStorage 'cabinet-studio.graphics' = '2d'. ?graphics=3d (or the setting '3d') clears it.
import { useSyncExternalStore } from 'react';

export interface GraphicsState {
  mode: '3d' | '2d';
  /** Turned off on purpose (review build, setting), rather than unavailable. */
  forced: boolean;
  /** Why 3D is off, in plain words; empty when it's on. */
  reason: string;
  /** For diagnosing: what the browser reported. */
  details: Record<string, string>;
}

let state: GraphicsState | null = null;
const listeners = new Set<() => void>();
const KEY = 'cabinet-studio.graphics';

function wanted(): '2d' | '3d' | null {
  try {
    const q = new URLSearchParams(location.search).get('graphics');
    if (q === '2d' || q === '3d') { localStorage.setItem(KEY, q); return q; }
  } catch { /* no address */ }
  // The device's own choice ("Try 3D", or turned off), then the build's
  try { const s = localStorage.getItem(KEY); if (s === '2d' || s === '3d') return s; } catch { /* storage blocked */ }
  const g = (globalThis as unknown as { __CS_GRAPHICS__?: string }).__CS_GRAPHICS__;
  return g === '2d' ? '2d' : null;
}

/** Ask for a WebGL context once, note what the browser reports, and let it go again. */
export function probeWebGL(): { ok: boolean; reason: string; details: Record<string, string> } {
  const details: Record<string, string> = {};
  try { details.browser = navigator.userAgent; } catch { /* none */ }
  if (typeof document === 'undefined') return { ok: false, reason: 'No page to draw in.', details };
  let failure = '';
  const canvas = document.createElement('canvas');
  canvas.addEventListener('webglcontextcreationerror', (e) => { failure = (e as WebGLContextEvent).statusMessage || failure; }, { once: true });
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try { gl = (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ?? (canvas.getContext('webgl') as WebGLRenderingContext | null); }
  catch (e) { failure = (e as Error).message; }
  if (!gl) {
    details.webgl = 'unavailable';
    if (failure) details.error = failure;
    return { ok: false, reason: `This browser didn’t give the page a WebGL graphics context${failure ? ` (${failure})` : ''}. It may be turned off, blocked by a policy or extension, unsupported, or running without a graphics processor.`, details };
  }
  details.webgl = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    details.renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    details.maxTexture = String(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  } catch { /* not told */ }
  try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* fine */ }
  // A software renderer works, just slowly: said, not refused
  if (/swiftshader|llvmpipe|software/i.test(details.renderer ?? '')) details.note = 'Software rendering (no graphics processor): 3D works but slowly.';
  return { ok: true, reason: '', details };
}

export function graphics(): GraphicsState {
  if (state) return state;
  const w = wanted();
  if (w === '2d') return (state = { mode: '2d', forced: true, reason: 'This copy runs without 3D graphics (WebGL turned off), as set for review or testing. Plans, elevations and drawings stand in for the 3D views.', details: {} });
  const p = probeWebGL();
  return (state = p.ok ? { mode: '3d', forced: false, reason: '', details: p.details } : { mode: '2d', forced: false, reason: p.reason, details: p.details });
}

/** A 3D view failed after all (the context couldn't be made, or was lost): the rest of the session draws in 2D. */
export function graphicsFailed(why: string) {
  const g = graphics();
  if (g.mode === '2d') return;
  state = { ...g, mode: '2d', reason: `The 3D view stopped: ${why}. Plans, elevations and drawings stand in for it; reload the page to try 3D again.`, details: { ...g.details, error: why } };
  listeners.forEach((f) => f());
}

/** Turn 3D on or off for this browser (a setting kept on the device). */
export function setGraphicsPreference(mode: '2d' | '3d' | null) {
  try { if (mode) localStorage.setItem(KEY, mode); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  // The address's own setting would put it straight back: take it off
  try { const u = new URL(location.href); if (u.searchParams.has('graphics')) { u.searchParams.delete('graphics'); history.replaceState(history.state, '', u.href); } } catch { /* no address */ }
  state = null;
  listeners.forEach((f) => f());
}

export const useGraphics = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, graphics, graphics);
export const has3d = () => graphics().mode === '3d';
