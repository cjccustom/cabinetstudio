// The customer portal on its own, for review: the real portal worker running in this page against
// fictional jobs in several states (a proposal to sign with choices; signed, with drawings to approve and
// a change order to review; signed, approved, a change order approved). Everything stays in this browser.
import { guardNetwork, makeEnv, portalViewer } from './runtime';

interface Demo { commit: string; build: string; portal: { kv: Record<string, never>; clock: Record<string, unknown> }; jobs: { token: string; name: string; state: string; try: string }[] }
const D = (window as unknown as { __DEMO__: Demo }).__DEMO__;
const PREFIX = 'cabinet-studio.portal-demo';
try {
  if (localStorage.getItem(`${PREFIX}.build`) !== D.build || location.hash === '#reset') {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
    localStorage.setItem(`${PREFIX}.build`, D.build);
  }
} catch { /* kept for this visit only */ }
guardNetwork();
const env = makeEnv(PREFIX, D.portal);

window.addEventListener('DOMContentLoaded', () => {
  const list = document.getElementById('jobs')!;
  list.innerHTML = D.jobs.map((j, i) => `<li><button data-i="${i}"><b>${j.name}</b><span>${j.state}</span></button><p>${j.try}</p></li>`).join('');
  const viewer = portalViewer(env, document.getElementById('viewer')!);
  const pick = (i: number) => { list.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i)); void viewer.show(`/p/${D.jobs[i].token}`); };
  list.addEventListener('click', (e) => { const b = (e.target as Element).closest('button[data-i]'); if (b) pick(Number(b.getAttribute('data-i'))); });
  document.getElementById('reset')!.addEventListener('click', () => { if (confirm('Put every demo job back as it was?')) { try { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k); } catch { /* */ } location.reload(); } });
  pick(0);
});
