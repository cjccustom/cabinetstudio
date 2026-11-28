// Runs before Cabinet Studio in the review build: loads the fictional samples into this browser (once
// per build, or again on "Reset"), answers the CJC Portal connector with the portal worker running in
// this page, refuses every outside service, and adds a small review bar: switch samples, open the
// client's pages, reset. Everything stays in this browser.
import { guardNetwork, makeEnv, ORIGIN, portalConnector, portalViewer, viewerCss } from './runtime';

interface Review {
  build: string; commit: string; version: string; built: string;
  projects: { key: string; name: string; json: string }[];
  shop: unknown;
  portal: { kv: Record<string, never>; clock: Record<string, unknown> };
  jobs: { token: string; name: string; state: string }[];
}
const R = (window as unknown as { __REVIEW__: Review }).__REVIEW__;
const SEEDED = 'cabinet-studio.review.build';

function seed(projectIndex = 0) {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cabinet-studio.')) localStorage.removeItem(k);
    localStorage.setItem('cabinet-studio.project.v1', R.projects[projectIndex].json);
    localStorage.setItem('cabinet-studio.shop.v1', JSON.stringify(R.shop));
    localStorage.setItem('cabinet-studio.mode', 'design');
    // The other samples as recovery copies too, so the app's own "Open a recovery copy" reaches them
    localStorage.setItem('cabinet-studio.snapshots.v1', JSON.stringify(R.projects.map((p, i) => ({ at: Date.parse(R.built) - i * 6e4, name: p.name, reason: 'Review sample', json: p.json }))));
    localStorage.setItem(SEEDED, R.build);
  } catch (e) { alert(`This browser won't keep data for this file (${(e as Error).message}). Open it in Chrome, Edge or Firefox from a folder on this computer.`); }
}

let fresh = false;
try { fresh = localStorage.getItem(SEEDED) !== R.build || location.hash === '#reset'; } catch { fresh = true; }
if (fresh) { seed(); if (location.hash === '#reset') history.replaceState(null, '', location.pathname); }

guardNetwork();
const env = makeEnv('cabinet-studio.review.portal', R.portal);
const mcp = portalConnector(env);
(window as unknown as { claude: unknown }).claude = { use: async (name: string) => (name === 'mcp' ? mcp : null) };

function openPortal(path: string) {
  let box = document.getElementById('rv-portal');
  if (!box) {
    box = document.createElement('div');
    box.id = 'rv-portal';
    document.body.appendChild(box);
  }
  box.hidden = false;
  const v = portalViewer(env, box, { onClose: () => { box!.hidden = true; } });
  void v.show(path);
}

// Links and windows to the client's page open in the viewer instead
const open = window.open.bind(window);
window.open = ((url?: string | URL, ...rest: unknown[]) => { const u = url ? new URL(String(url), location.href) : null; if (u && u.origin === ORIGIN) { openPortal(u.pathname + u.search + u.hash); return null; } return open(url as string, ...(rest as [string, string])); }) as typeof window.open;
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
  if (a && a.href.startsWith(ORIGIN)) { e.preventDefault(); e.stopPropagation(); const u = new URL(a.href); openPortal(u.pathname + u.search + u.hash); }
}, true);

window.addEventListener('DOMContentLoaded', () => {
  const st = document.createElement('style');
  st.textContent = `${viewerCss}
#rv-bar{position:fixed;left:10px;bottom:10px;z-index:99999;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:min(820px,calc(100vw - 20px));background:#22201c;color:#f3efe6;font:12px/1.3 system-ui,sans-serif;padding:6px 8px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.25)}
#rv-bar select{width:auto;max-width:280px;min-width:0}#rv-bar select,#rv-bar button{font:inherit;margin:0;background:#3a362f;color:#fff;border:0;border-radius:5px;padding:4px 8px}#rv-bar b{color:#f2c879}#rv-bar .min{background:none;padding:2px 4px}
#rv-bar.folded>:not(.min){display:none}
#rv-portal{position:fixed;inset:4vh 4vw;z-index:99998;display:flex;flex-direction:column;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.35)}#rv-portal[hidden]{display:none}`;
  document.head.appendChild(st);
  const bar = document.createElement('div');
  bar.id = 'rv-bar';
  bar.innerHTML = `<b>Review build</b><span>fictional data · simulated portal · ${R.commit.slice(0, 7)}</span>
<select aria-label="Sample project">${R.projects.map((p, i) => `<option value="${i}">${p.name.replace(/[<&]/g, '')}</option>`).join('')}</select>
<select aria-label="Client pages"><option value="">Client pages…</option>${R.jobs.map((j) => `<option value="/p/${j.token}">${j.name.replace(/[<&]/g, '')} (${j.state})</option>`).join('')}</select>
<button data-a="reset" title="Put every sample back as it was">Reset all</button><button class="min" data-a="fold" title="Fold away">▾</button>`;
  document.body.appendChild(bar);
  const [proj, pages] = Array.from(bar.querySelectorAll('select'));
  try { const cur = JSON.parse(localStorage.getItem('cabinet-studio.project.v1') ?? '{}').projectId; const i = R.projects.findIndex((p) => JSON.parse(p.json).projectId === cur); if (i >= 0) proj.value = String(i); } catch { /* first sample */ }
  proj.addEventListener('change', () => {
    if (!confirm('Open this sample? Changes to the design on screen are kept as a recovery copy.')) return;
    try { localStorage.setItem('cabinet-studio.project.v1', R.projects[Number(proj.value)].json); } catch { /* storage */ }
    location.reload();
  });
  pages.addEventListener('change', () => { if (pages.value) openPortal(pages.value); pages.value = ''; });
  bar.querySelector('[data-a=reset]')!.addEventListener('click', () => {
    if (!confirm('Put every sample (designs, business records and client pages) back as they were in this build?')) return;
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('cabinet-studio.')) localStorage.removeItem(k); } catch { /* storage */ }
    location.hash = 'reset'; location.reload();
  });
  bar.querySelector('[data-a=fold]')!.addEventListener('click', () => bar.classList.toggle('folded'));
});
