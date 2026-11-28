// The review build's simulated portal: the real portal worker (portal/src/worker.ts, the code deployed
// to Cloudflare) running inside the page against storage kept in this browser, plus a viewer that shows
// the client's pages it draws. Nothing leaves the browser: calls to QuickBooks, Dropbox, email or any
// other outside service are refused here and the worker carries on as it does when they're down.
import worker from '../../portal/src/worker';
import { ShopClock } from '../../portal/src/clockDO';

export const ORIGIN = 'https://portal.review.example';
export const SHOP_KEY = 'review-build-demo-key';

type Stored = string | { b64: string };
const enc = (v: string | ArrayBuffer | ArrayBufferView): Stored => {
  if (typeof v === 'string') return v;
  const u = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return { b64: btoa(s) };
};
const dec = (v: Stored) => (typeof v === 'string' ? v : Uint8Array.from(atob(v.b64), (c) => c.charCodeAt(0)).buffer);

/** A store kept in memory and, where there's room, in this browser's storage under `key`. */
function persisted(key: string, seed: Record<string, Stored>) {
  let m = new Map<string, { v: Stored; meta?: unknown }>();
  try { const s = localStorage.getItem(key); if (s) m = new Map(Object.entries(JSON.parse(s))); } catch { /* fresh */ }
  if (!m.size) for (const [k, v] of Object.entries(seed)) m.set(k, typeof v === 'object' && v && 'v' in (v as object) ? v as never : { v });
  let t = 0;
  const save = () => { clearTimeout(t); t = window.setTimeout(() => { try { localStorage.setItem(key, JSON.stringify(Object.fromEntries(m))); } catch { /* too big for this browser's storage: kept for this visit */ } }, 200); };
  return { m, save };
}

export function makeEnv(prefix: string, seed: { kv: Record<string, Stored>; clock: Record<string, unknown> }) {
  const { m, save } = persisted(`${prefix}.kv`, seed.kv);
  const KV = {
    async get(k: string, t?: string) { const e = m.get(k); if (!e) return null; const v = dec(e.v); if (t === 'json') return JSON.parse(typeof v === 'string' ? v : new TextDecoder().decode(v)); if (t === 'arrayBuffer') return typeof v === 'string' ? new TextEncoder().encode(v).buffer : v; return typeof v === 'string' ? v : new TextDecoder().decode(v); },
    async getWithMetadata(k: string, t?: string) { const e = m.get(k); return e ? { value: await KV.get(k, t), metadata: e.meta ?? null } : { value: null, metadata: null }; },
    async put(k: string, v: string | ArrayBuffer, o?: { metadata?: unknown }) { m.set(k, { v: enc(v), ...(o?.metadata ? { meta: o.metadata } : {}) }); save(); },
    async delete(k: string) { m.delete(k); save(); },
    async list({ prefix: p = '' }: { prefix?: string } = {}) { return { keys: [...m.keys()].filter((k) => k.startsWith(p)).map((name) => ({ name, metadata: m.get(name)?.meta })), list_complete: true }; },
  };
  const c = persisted(`${prefix}.clock`, seed.clock as Record<string, Stored>);
  const store = {
    async get<T>(k: string) { const e = c.m.get(k); return e === undefined ? undefined : (structuredClone(e.v) as T); },
    async put<T>(k: string, v: T) { c.m.set(k, { v: structuredClone(v) as never }); c.save(); },
    async delete(k: string) { const had = c.m.delete(k); c.save(); return had; },
    async list<T>({ prefix: p = '' }: { prefix?: string } = {}) { return new Map([...c.m.entries()].filter(([k]) => k.startsWith(p)).map(([k, e]) => [k, structuredClone(e.v) as T])); },
  };
  const dobj = new ShopClock({ storage: store } as never);
  return { PORTAL: KV, SHOP_KEY, CLOCK: { idFromName: () => 'owner', get: () => ({ fetch: (u: string, init?: RequestInit) => dobj.fetch(new Request(u, init)) }) } };
}

/** Nothing outside the browser: QuickBooks, Dropbox, email and the rest are refused, as if offline. */
export function guardNetwork() {
  const real = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (/^(data|blob):/.test(url) || url.startsWith(location.href.split('#')[0].replace(/[^/]*$/, ''))) return real(input, init);
    throw new TypeError(`Not connected in the review build (simulated): ${new URL(url, location.href).host}`);
  }) as typeof fetch;
}

const shopCode = async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`cjc-portal-connector:${SHOP_KEY}`)))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
type Env = ReturnType<typeof makeEnv>;
export const portalFetch = (env: Env, path: string, init?: RequestInit) => (worker as unknown as { fetch: (r: Request, e: Env) => Promise<Response> }).fetch(new Request(new URL(path, ORIGIN).href, { ...init, headers: { 'cf-connecting-ip': '198.51.100.7', 'user-agent': 'Review build browser', ...(init?.headers as Record<string, string> ?? {}) } }), env);

/** The CJC Portal connector, as Cabinet Studio calls it, answered by the worker in this page. */
export function portalConnector(env: Env) {
  return {
    async callTool(server: string, name: string, input: Record<string, unknown> = {}) {
      if (server !== 'CJC Portal') throw Object.assign(new Error(`${server} isn’t connected in the review build (simulated).`), { code: 'server_not_connected' });
      const r = await portalFetch(env, `/${await shopCode()}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) });
      const j = (await r.json()) as { result?: { isError?: boolean; structuredContent?: unknown; content: { text: string }[] }; error?: { message: string } };
      if (j.error) throw Object.assign(new Error(j.error.message), { code: 'tool_error', result: { content: [{ text: j.error.message }] } });
      if (j.result?.isError) throw Object.assign(new Error(j.result.content[0]?.text), { code: 'tool_error', result: j.result });
      return { payload: j.result?.structuredContent, content: j.result?.content ?? [] };
    },
  };
}

/**
 * The client's pages as the portal draws them, in a frame: links and forms inside go to the worker in
 * this page (sign, approve, choose, comment), pictures are fetched from it, and redirects are followed.
 */
export function portalViewer(env: Env, host: HTMLElement, opts: { onClose?: () => void; title?: string } = {}) {
  host.innerHTML = `<div class="rv-bar"><button data-a="back" title="Back">←</button><span class="rv-path"></span><label class="rv-phone"><input type="checkbox"> Phone width</label>${opts.onClose ? '<button data-a="close">Close</button>' : ''}</div><div class="rv-stage"><iframe title="${opts.title ?? 'Client page (simulated portal)'}" sandbox="allow-scripts allow-same-origin allow-forms allow-modals"></iframe></div>`;
  const frame = host.querySelector('iframe')!;
  const pathEl = host.querySelector('.rv-path')!;
  const history: string[] = [];
  (window as unknown as { __rvFetch: unknown }).__rvFetch = (u: string, init?: RequestInit) => portalFetch(env, new URL(u, ORIGIN + (history.at(-1) ?? '/')).pathname + new URL(u, ORIGIN).search, init);
  const show = async (path: string, init?: RequestInit, push = true): Promise<void> => {
    let res = await portalFetch(env, path, init);
    for (let i = 0; i < 5 && res.status >= 300 && res.status < 400 && res.headers.get('location'); i++) { const loc = new URL(res.headers.get('location')!, ORIGIN); path = loc.pathname + loc.search + loc.hash; res = await portalFetch(env, path); }
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('text/html')) { const url = URL.createObjectURL(await res.blob()); window.open(url, '_blank'); return; }
    if (push) history.push(path);
    pathEl.textContent = `${ORIGIN.replace('https://', '')}${path.split('#')[0]}`;
    let html = await res.text();
    // The page's own requests (comments, live updates) go to the worker here too
    html = html.replace(/<head>/i, `<head><base href="${ORIGIN}${path.split('#')[0]}"><script>window.fetch=function(u,i){return parent.__rvFetch(String(u),i)}</script>`);
    frame.srcdoc = html;
    await new Promise((ok) => frame.addEventListener('load', ok, { once: true }));
    const doc = frame.contentDocument!;
    for (const img of Array.from(doc.querySelectorAll('img[src]'))) {
      const src = img.getAttribute('src')!;
      if (/^(data|blob):/.test(src)) continue;
      try { const r = await portalFetch(env, new URL(src, ORIGIN + path).pathname); if (r.ok) img.setAttribute('src', URL.createObjectURL(await r.blob())); } catch { /* left as is */ }
    }
    const hash = path.split('#')[1];
    if (hash) doc.getElementById(decodeURIComponent(hash))?.scrollIntoView();
    doc.addEventListener('click', (e) => {
      const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const u = new URL(a.getAttribute('href')!, ORIGIN + path);
      if (u.origin !== ORIGIN) { if (!/^(mailto|tel):/.test(u.protocol)) { e.preventDefault(); alert('Links outside the portal are off in the review build.'); } return; }
      if (u.pathname === path.split('#')[0].split('?')[0] && u.hash && !u.search) return;
      e.preventDefault();
      void show(u.pathname + u.search + u.hash);
    });
    doc.addEventListener('submit', (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      const f = e.target as HTMLFormElement;
      const fd = new FormData(f, (e as SubmitEvent).submitter);
      const u = new URL(f.getAttribute('action') || path, ORIGIN + path);
      const method = (f.getAttribute('method') || 'get').toUpperCase();
      if (method === 'GET') void show(`${u.pathname}?${new URLSearchParams(fd as never)}`);
      else void show(u.pathname + u.search, { method: 'POST', body: f.enctype === 'multipart/form-data' ? fd : new URLSearchParams(fd as never) });
    });
  };
  host.querySelector('[data-a=back]')!.addEventListener('click', () => { if (history.length > 1) { history.pop(); void show(history.at(-1)!, undefined, false); } });
  host.querySelector('[data-a=close]')?.addEventListener('click', () => opts.onClose?.());
  host.querySelector('.rv-phone input')!.addEventListener('change', (e) => host.classList.toggle('rv-narrow', (e.target as HTMLInputElement).checked));
  return { show };
}

export const viewerCss = `.rv-bar{display:flex;gap:8px;align-items:center;padding:8px 10px;background:#22201c;color:#f3efe6;font:13px system-ui}.rv-bar button{font:inherit;background:#3a362f;color:#fff;border:0;border-radius:6px;padding:5px 10px;cursor:pointer}.rv-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.8}
.rv-stage{flex:1;display:flex;justify-content:center;background:#e9e4da;min-height:0}.rv-stage iframe{border:0;width:100%;height:100%;background:#fff}.rv-narrow .rv-stage iframe{width:390px;box-shadow:0 0 0 1px #c9c1b2}`;
