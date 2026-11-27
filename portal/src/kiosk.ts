// The Shop Clock kiosk at /clock: a small page of its own (no Cabinet Studio, no 3D), for a tablet
// on the shop wall, an iPad or an iPhone, and installable on the Home Screen. Big buttons: one tap
// switches the activity (ending the last one), the project carries on; break, pause, resume, clock out.
// It remembers the last project and activity, keeps working offline (changes wait in this device's
// storage with the time they happened, and go to the portal when it's back), and points out a timer
// that's been forgotten. The device is paired once with a code from Cabinet Studio; its token works
// for the clock only.
import { ICON_180, ICON_512 } from './kioskIcons';

export const kioskManifest = () => JSON.stringify({
  name: 'Shop Clock', short_name: 'Shop Clock', start_url: '/clock', scope: '/clock', display: 'standalone', orientation: 'any',
  background_color: '#16201b', theme_color: '#2b4a3c',
  icons: [{ src: '/clock/icon-180.png', sizes: '180x180', type: 'image/png' }, { src: '/clock/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
});
export const kioskIcon = (size: 180 | 512) => Uint8Array.from(atob(size === 180 ? ICON_180 : ICON_512), (c) => c.charCodeAt(0));

/** The service worker: the page and its icons from the cache when offline; the clock's API never cached. */
export const kioskSw = String.raw`
var C = 'shopclock-v1';
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(['/clock', '/clock/manifest.webmanifest', '/clock/icon-180.png']); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); })); })); self.clients.claim(); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.indexOf('/clock/api/') === 0 || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) { var copy = r.clone(); caches.open(C).then(function (c) { c.put(e.request, copy); }); return r; }).catch(function () { return caches.match(e.request).then(function (m) { return m || caches.match('/clock'); }); }));
});`;

export function kioskPage(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Shop Clock">
<meta name="theme-color" content="#2b4a3c">
<link rel="manifest" href="/clock/manifest.webmanifest"><link rel="apple-touch-icon" href="/clock/icon-180.png">
<title>Shop Clock</title>
<style>
:root{--bg:#f4f1ea;--card:#fff;--ink:#16201b;--muted:#5d6a63;--line:#d9d4c8;--accent:#2b4a3c;--accent-ink:#fff;--warn:#b5541b;--warn-bg:#fde9da;--ok:#2f7a4f;--pause:#8a6d1c;--btn:#e9e4d8}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#121815;--card:#1c2420;--ink:#eef2ee;--muted:#9aa8a0;--line:#2d3833;--accent:#5fa37e;--accent-ink:#0d1410;--warn:#f0995e;--warn-bg:#3a2417;--ok:#6cc08f;--pause:#e1c062;--btn:#26302b}}
:root[data-theme=dark]{--bg:#121815;--card:#1c2420;--ink:#eef2ee;--muted:#9aa8a0;--line:#2d3833;--accent:#5fa37e;--accent-ink:#0d1410;--warn:#f0995e;--warn-bg:#3a2417;--ok:#6cc08f;--pause:#e1c062;--btn:#26302b}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.35 -apple-system,system-ui,"Segoe UI",sans-serif;-webkit-user-select:none;user-select:none}
body{padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
button{font:inherit;color:inherit;border:0;border-radius:14px;background:var(--btn);padding:14px;min-height:64px;cursor:pointer;touch-action:manipulation}
button:active{transform:scale(.98);filter:brightness(.95)}
.wrap{max-width:1100px;margin:0 auto;display:grid;gap:12px}
.now{background:var(--card);border-radius:18px;padding:16px 18px;display:grid;gap:4px;border:2px solid var(--line)}
.now.running{border-color:var(--ok)}.now.paused{border-color:var(--pause)}
.status{font-size:15px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.now.running .status{color:var(--ok)}.now.paused .status{color:var(--pause)}
.proj{font-size:clamp(24px,5vw,40px);font-weight:700;line-height:1.1;word-break:break-word}
.act{font-size:clamp(22px,4.4vw,34px);color:var(--accent);font-weight:600}
.elapsed{font-size:clamp(56px,14vw,120px);font-weight:700;font-variant-numeric:tabular-nums;line-height:1;letter-spacing:-.02em}
.sub{color:var(--muted);font-size:16px}
.row{display:flex;gap:10px;flex-wrap:wrap}.row>button{flex:1 1 140px}
.big{font-size:22px;font-weight:700;min-height:84px}
.go{background:var(--accent);color:var(--accent-ink)}
.stop{background:var(--warn);color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.grid button{min-height:92px;font-size:20px;font-weight:650;text-align:left;display:flex;align-items:flex-end}
.grid button.on{background:var(--accent);color:var(--accent-ink)}
.alert{background:var(--warn-bg);color:var(--ink);border:2px solid var(--warn);border-radius:16px;padding:14px;display:grid;gap:10px}
.alert b{font-size:20px}
.bar{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--muted);font-size:15px}
.bar button{min-height:44px;padding:8px 14px;font-size:15px}
.net{padding:4px 10px;border-radius:99px;background:var(--btn)}.net.off{background:var(--warn);color:#fff}
.today{background:var(--card);border-radius:16px;padding:12px 16px}
.today h3{margin:0 0 6px;font-size:16px;color:var(--muted);font-weight:600}
.today ul{list-style:none;margin:0;padding:0}.today li{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:16px}
.tag{font-size:12px;padding:1px 6px;border-radius:6px;background:var(--btn);color:var(--muted);margin-left:6px}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;z-index:5}
.sheet{background:var(--bg);width:100%;max-width:760px;max-height:88vh;overflow:auto;border-radius:20px 20px 0 0;padding:16px 16px max(20px,env(safe-area-inset-bottom));display:grid;gap:10px}
.sheet h2{margin:0;font-size:22px}
.sheet input[type=search],.sheet input[type=text],.sheet input[type=time]{font:inherit;font-size:22px;padding:14px;border-radius:12px;border:2px solid var(--line);background:var(--card);color:var(--ink);width:100%}
.list{display:grid;gap:8px}.list button{text-align:left;min-height:68px;font-size:20px}
.list button small{display:block;color:var(--muted);font-size:14px}
.star{float:right;font-size:24px;opacity:.35}.star.on{opacity:1;color:var(--pause)}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:12px 18px;border-radius:12px;z-index:9;font-size:17px;max-width:90vw}
.pairbox{max-width:520px;margin:10vh auto;background:var(--card);border-radius:18px;padding:22px;display:grid;gap:12px}
.pairbox input{font:inherit;font-size:30px;letter-spacing:.2em;text-transform:uppercase;text-align:center;padding:14px;border-radius:12px;border:2px solid var(--line);background:var(--bg);color:var(--ink)}
.machine{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:var(--card);border-radius:16px;padding:10px 14px}
.machine b{flex:1 1 auto}.machine button{min-height:56px}
label.chk{display:flex;gap:8px;align-items:center;font-size:16px}
label.chk input{width:26px;height:26px}
@media (min-width:900px){.wrap{grid-template-columns:1.1fr 1fr;align-items:start}.now,.alert,.ctl{grid-column:1}.acts{grid-column:2;grid-row:1/span 4}.today,.machine,.bar{grid-column:1/-1}}
</style></head><body><div id="app"></div>
<script>
(function () {
  var API = '/clock/api/';
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } return null; }
  function jget(k, d) { try { var v = ls(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  var token = ls('shopclock.token');
  var queue = jget('shopclock.queue', []);
  var st = jget('shopclock.state', null);
  var prefs = jget('shopclock.prefs', {});
  var offset = 0, online = true, busy = false, modal = null, toastT = 0, lastErr = '';
  var app = document.getElementById('app');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function save() { ls('shopclock.queue', JSON.stringify(queue)); ls('shopclock.state', JSON.stringify(st)); ls('shopclock.prefs', JSON.stringify(prefs)); }
  function oid() { return 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
  function now() { return Date.now() + offset; }
  function toast(t) { var d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); clearTimeout(toastT); toastT = setTimeout(function () { d.remove(); }, 4000); }
  function api(m, body) {
    return fetch(API + m, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: 'The portal didn’t answer properly.' }; }).then(function (j) {
        if (r.status === 401 && m !== 'pair') { token = null; ls('shopclock.token', null); render(); }
        if (!j.ok) { var e = new Error(j.error || 'Refused'); e.status = r.status; e.refused = true; throw e; }
        return m === 'pair' ? j : j.result;
      });
    });
  }
  function act(id) { var a = st && (st.activities || []).filter(function (x) { return x.id === id; })[0]; return a || { id: id, label: id, project: true }; }
  function job(id) { if (id === 'shop') return { id: 'shop', name: 'Shop and business', code: 'SHOP' }; var j = st && (st.jobs || []).filter(function (x) { return x.id === id; })[0]; return j || { id: id, name: 'Project', code: '' }; }
  function hms(ms) { var s = Math.max(0, Math.floor(ms / 1000)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function hm(t) { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function dur(ms) { var m = Math.round(ms / 60000); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60 < 10 ? '0' : '') + (m % 60) + 'm'; }

  /* What a change does, here and now, before the portal confirms it (it decides, when it answers) */
  function local(op) {
    var t = st.timer, last = st.last || (t ? { jobId: t.jobId, activity: t.activity } : null), at = op.at;
    function close() { if (t && t.state === 'running' && at > t.since) st.today.push({ id: 'local-' + op.opId, jobId: t.jobId, phase: t.activity, start: t.since, end: at, status: 'confirmed', local: true }); }
    function run(j, a) { if (t && t.state === 'running' && t.jobId === j && t.activity === a) return; close(); st.timer = { state: 'running', jobId: j, activity: a, since: at, day: t ? t.day : at }; st.last = { jobId: j, activity: a }; }
    if (op.op === 'stop') { close(); st.timer = null; }
    else if (op.op === 'pause' || op.op === 'break') { close(); st.timer = { state: 'paused', jobId: t.jobId, activity: t.activity, since: at, day: t.day, paused: op.op }; }
    else if (op.op === 'resume' || op.op === 'resumeLast') { var l = t || last; run(l.jobId, l.activity); }
    else if (op.op === 'switchActivity') { var a = act(op.activity); run(a.project ? (op.jobId || (t ? t.jobId : last && last.jobId)) : 'shop', a.id); }
    else if (op.op === 'switchJob') { run(op.jobId, op.activity || (t ? t.activity : last.activity)); }
    else if (op.op === 'start') { run(op.jobId, op.activity); }
  }
  function send(op) {
    op.opId = oid(); op.at = now();
    try { local(op); } catch (e) { /* the portal decides */ }
    queue.push({ m: 'op', body: op }); save(); render(); flush();
  }
  function sendMachine(body) { body.opId = oid(); body.at = now(); queue.push({ m: 'machine', body: body }); if (body.op === 'start') st.machine = { jobId: body.jobId, since: body.at, attended: body.attended }; else st.machine = null; save(); render(); flush(); }
  function flush() {
    if (busy || !token) return;
    if (!queue.length) return refresh();
    busy = true;
    var ops = []; while (queue.length && queue[0].m === 'op' && ops.length < 50) ops.push(queue[0].body), queue.shift();
    var p = ops.length ? api('sync', { ops: ops }).then(function (r) { r.results.forEach(function (x) { if (!x.ok) toast(x.error); }); took(r.state); })
      : api(queue[0].m, queue[0].body).then(function () { queue.shift(); }, function (e) { if (e.refused) { toast(e.message); queue.shift(); } else throw e; });
    p.then(function () { online = true; busy = false; save(); if (queue.length) flush(); else refresh(); }, function (e) {
      busy = false;
      if (e.refused) { toast(e.message); save(); refresh(); return; }
      // Offline: put them back, in order, and try again shortly
      queue = ops.map(function (o) { return { m: 'op', body: o }; }).concat(queue); online = false; save(); render();
    });
  }
  function took(s) { if (!s) return; offset = s.now - Date.now(); st = s; online = true; save(); render(); }
  function refresh() { if (!token || busy) return; api('state').then(took, function (e) { if (!e.refused) { online = false; render(); } }); }

  /* ---------- Screens ---------- */
  function pairScreen() {
    app.innerHTML = '<div class="pairbox"><h1 style="margin:0">Shop Clock</h1><p class="sub">In Cabinet Studio, open Job &amp; clock → Devices → Pair a device, and type the code here.</p>' +
      '<input id="code" maxlength="9" autocomplete="off" autocapitalize="characters" placeholder="CODE"><input id="name" type="text" placeholder="This device (e.g. Shop tablet)" style="font-size:20px;letter-spacing:0;text-transform:none">' +
      '<button class="big go" id="pair">Pair</button><p class="sub" id="perr">' + esc(lastErr) + '</p></div>';
    document.getElementById('pair').onclick = function () {
      var code = document.getElementById('code').value, name = document.getElementById('name').value || 'Shop tablet';
      fetch(API + 'pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code, kind: 'kiosk', label: name }) }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) { lastErr = j.error; return pairScreen(); }
        token = j.token; ls('shopclock.token', token); lastErr = ''; refresh();
      }, function () { lastErr = 'No connection. Pairing needs the internet once.'; pairScreen(); });
    };
  }
  function render() {
    var old = document.querySelectorAll('.modal'); for (var i = 0; i < old.length; i++) old[i].remove();
    if (!token) return pairScreen();
    if (!st) { app.innerHTML = '<div class="pairbox"><p>Loading the clock…</p></div>'; return; }
    var t = st.timer, n = now();
    var cls = t ? t.state : 'idle';
    var head = t ? '<div class="status">' + (t.state === 'running' ? 'Working' : t.paused === 'break' ? 'On a break' : 'Paused') + '</div><div class="proj">' + esc(job(t.jobId).name) + '</div><div class="act">' + esc(act(t.activity).label) + '</div><div class="elapsed" id="el">' + hms(n - t.since) + '</div><div class="sub">' + (t.state === 'running' ? 'since ' + hm(t.since) : 'paused at ' + hm(t.since)) + ' · clocked in ' + hm(t.day) + '</div>'
      : '<div class="status">Not clocked in</div><div class="proj">' + (st.last ? esc(job(st.last.jobId).name) : 'Pick a project') + '</div><div class="act">' + (st.last ? esc(act(st.last.activity).label) : '') + '</div><div class="elapsed">0:00:00</div>';
    var al = (st.alerts || []).filter(function (a) { return !(prefs.ack && prefs.ack.since === a.since && n - prefs.ack.at < 2 * 3600e3); })[0];
    var alert = al ? '<div class="alert"><b>' + esc(al.text) + '</b><div class="row"><button class="big" data-a="still">Still working</button><button class="big stop" data-a="stopat">It stopped at…</button></div></div>' : '';
    var ctl = t ? (t.state === 'running' ? '<div class="row ctl"><button class="big" data-a="break">Break</button><button class="big" data-a="pause">Pause</button><button class="big stop" data-a="out">Clock out</button></div>'
      : '<div class="row ctl"><button class="big go" data-a="resume">Resume</button><button class="big stop" data-a="out">Clock out</button></div>')
      : '<div class="row ctl"><button class="big go" data-a="startlast"' + (st.last ? '' : ' disabled') + '>' + (st.last ? 'Start: ' + esc(act(st.last.activity).label) : 'Start') + '</button><button class="big" data-a="proj">Pick project</button></div>';
    var favs = (st.favorites || []).map(act).filter(function (a) { return a && a.label; });
    var grid = '<div class="acts"><div class="bar"><span>' + (t ? 'Switch to' : 'Start') + (t || st.last ? ' (' + esc(job(t ? t.jobId : st.last.jobId).name) + ')' : '') + '</span><button data-a="proj">Change project</button></div><div class="grid">' +
      favs.map(function (a) { return '<button data-act="' + esc(a.id) + '" class="' + (t && t.state === 'running' && t.activity === a.id ? 'on' : '') + '">' + esc(a.label) + '</button>'; }).join('') + '<button data-a="more">More…</button></div></div>';
    var m = st.machine;
    var mach = '<div class="machine"><b>CNC ' + (m ? 'running ' + hms(n - m.since) + (m.attended ? ' (attended)' : '') : 'idle') + '</b>' + (m ? '<button data-a="cncstop">CNC stop</button>' : '<button data-a="cncstart">CNC start</button><label class="chk"><input type="checkbox" id="att"' + (prefs.attended ? ' checked' : '') + '> I’ll stand at it</label>') + '</div>';
    var today = (st.today || []).slice().sort(function (a, b) { return b.start - a.start; });
    var total = today.reduce(function (s, e) { return s + (e.end - e.start); }, 0) + (t && t.state === 'running' ? n - t.since : 0);
    var tl = '<div class="today"><h3>Today · ' + dur(total) + '</h3><ul>' + today.slice(0, 12).map(function (e) { return '<li><span>' + hm(e.start) + '–' + hm(e.end) + ' ' + esc(act(e.phase).label) + (e.status === 'provisional' ? '<span class="tag">detected</span>' : '') + (e.review ? '<span class="tag">check</span>' : '') + '</span><span>' + esc(job(e.jobId).name) + ' · ' + dur(e.end - e.start) + '</span></li>'; }).join('') + '</ul></div>';
    var bar = '<div class="bar"><span class="net' + (online ? '' : ' off') + '">' + (online ? 'Up to date' : 'Offline') + (queue.length ? ' · ' + queue.length + ' waiting' : '') + '</span><span><button data-a="wake">' + (prefs.wake ? 'Screen stays on' : 'Keep screen on') + '</button> <button data-a="settings">Settings</button></span></div>';
    app.innerHTML = '<div class="wrap"><div class="now ' + cls + '">' + head + '</div>' + alert + ctl + grid + mach + tl + bar + '</div>';
    if (modal) modal();
  }
  function sheet(title, inner, wire) {
    modal = function () {
      var d = document.createElement('div'); d.className = 'modal'; d.innerHTML = '<div class="sheet"><div class="bar"><h2>' + esc(title) + '</h2><button data-x="1">Close</button></div>' + inner + '</div>';
      d.onclick = function (e) { if (e.target === d || e.target.getAttribute('data-x')) { modal = null; render(); } };
      document.body.appendChild(d); wire(d);
    };
    render();
  }
  function closeSheet() { modal = null; render(); }
  function projects(then) {
    var jobs = (st.jobs || []).slice();
    var recent = (st.today || []).map(function (e) { return e.jobId; });
    jobs.sort(function (a, b) { return (recent.indexOf(b.id) >= 0) - (recent.indexOf(a.id) >= 0); });
    var list = function (q) { return jobs.filter(function (j) { return !q || (j.name + ' ' + (j.client || '') + ' ' + j.code).toLowerCase().indexOf(q.toLowerCase()) >= 0; }).map(function (j) { return '<button data-j="' + esc(j.id) + '">' + esc(j.name) + '<small>' + esc(j.client || '') + ' ' + esc(j.code) + '</small></button>'; }).join('') + '<button data-j="shop">Shop and business<small>marketing, the books, maintenance</small></button>'; };
    sheet('Project', '<input type="search" id="q" placeholder="Search"><div class="list" id="pl">' + list('') + '</div>', function (d) {
      var q = d.querySelector('#q'); q.oninput = function () { d.querySelector('#pl').innerHTML = list(q.value); };
      d.querySelector('#pl').onclick = function (e) { var b = e.target.closest('[data-j]'); if (!b) return; closeSheet(); then(b.getAttribute('data-j')); };
    });
  }
  function needsProject(a, then) { var t = st.timer, l = st.last; var cur = t ? t.jobId : l && l.jobId; if (a.project && (!cur || cur === 'shop')) projects(function (j) { then(j); }); else then(null); }
  function choose(id) {
    var a = act(id);
    needsProject(a, function (j) {
      if (st.timer) send(j ? { op: 'start', jobId: j, activity: a.id } : { op: 'switchActivity', activity: a.id });
      else send({ op: 'start', jobId: j || (a.project ? st.last && st.last.jobId : 'shop'), activity: a.id });
    });
  }
  function more() {
    var favs = st.favorites || [];
    var items = function () { return (st.activities || []).filter(function (a) { return a.kind !== 'machine' && a.kind !== 'break'; }).map(function (a) { return '<button data-act="' + esc(a.id) + '">' + esc(a.label) + '<span class="star' + (favs.indexOf(a.id) >= 0 ? ' on' : '') + '" data-star="' + esc(a.id) + '">★</span><small>' + (a.project ? 'on a project' : 'the shop’s own time') + '</small></button>'; }).join(''); };
    sheet('Activities', '<p class="sub">Tap to switch. Tap ★ to put it on the main screen.</p><div class="list" id="al">' + items() + '</div>', function (d) {
      d.querySelector('#al').onclick = function (e) {
        var s = e.target.closest('[data-star]');
        if (s) { e.stopPropagation(); var id = s.getAttribute('data-star'); favs = favs.indexOf(id) >= 0 ? favs.filter(function (x) { return x !== id; }) : favs.concat([id]); st.favorites = favs; save(); d.querySelector('#al').innerHTML = items(); api('settings', { patch: { favorites: favs } }).then(function () { refresh(); }, function (er) { toast(er.message); }); return; }
        var b = e.target.closest('[data-act]'); if (b) { closeSheet(); choose(b.getAttribute('data-act')); }
      };
    });
  }
  function stopAt() {
    var t = st.timer; var def = new Date(Math.min(now(), t.since + 8 * 3600e3));
    var v = (def.getHours() < 10 ? '0' : '') + def.getHours() + ':' + (def.getMinutes() < 10 ? '0' : '') + def.getMinutes();
    sheet('When did work stop?', '<p class="sub">Started ' + hm(t.since) + ' on ' + new Date(t.since).toLocaleDateString() + '.</p><input type="time" id="tm" value="' + v + '"><button class="big stop" id="ok">Clock out at that time</button>', function (d) {
      d.querySelector('#ok').onclick = function () {
        var p = d.querySelector('#tm').value.split(':'); var at = new Date(t.since); at.setHours(+p[0], +p[1], 0, 0); if (at.getTime() < t.since) at.setDate(at.getDate() + 1);
        closeSheet(); var op = { op: 'stop' }; op.opId = oid(); op.at = Math.min(at.getTime(), now()); try { local(op); } catch (e) {} queue.push({ m: 'op', body: op }); save(); render(); flush();
      };
    });
  }
  function settings() {
    sheet('Settings', '<div class="list"><button id="lk">Lock Screen shows: ' + ((st.settings && st.settings.lockScreen) === 'code' ? 'project codes' : 'project names') + '<small>On the iPhone’s Lock Screen and Live Activity</small></button><button id="th">Theme: ' + (prefs.theme || 'automatic') + '</button><button id="sy">Sync now<small>' + queue.length + ' changes waiting</small></button><button id="up" class="stop">Unpair this device</button></div>', function (d) {
      d.querySelector('#lk').onclick = function () { var v = (st.settings && st.settings.lockScreen) === 'code' ? 'name' : 'code'; api('settings', { patch: { lockScreen: v } }).then(function () { closeSheet(); refresh(); }, function (e) { toast(e.message); }); };
      d.querySelector('#th').onclick = function () { prefs.theme = prefs.theme === 'dark' ? 'light' : prefs.theme === 'light' ? '' : 'dark'; theme(); save(); closeSheet(); };
      d.querySelector('#sy').onclick = function () { closeSheet(); flush(); };
      d.querySelector('#up').onclick = function () { if (queue.length && !confirm(queue.length + ' changes haven’t reached the portal yet. Unpair anyway?')) return; token = null; ls('shopclock.token', null); queue = []; save(); closeSheet(); };
    });
  }
  function theme() { if (prefs.theme) document.documentElement.setAttribute('data-theme', prefs.theme); else document.documentElement.removeAttribute('data-theme'); }
  var wl = null;
  function wake() { if (!prefs.wake || !navigator.wakeLock || document.visibilityState !== 'visible') return; navigator.wakeLock.request('screen').then(function (l) { wl = l; }, function () {}); }

  app.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var a = b.getAttribute('data-a'), id = b.getAttribute('data-act');
    if (id) return choose(id);
    if (a === 'break') send({ op: 'break' });
    else if (a === 'pause') send({ op: 'pause' });
    else if (a === 'resume') send({ op: 'resume' });
    else if (a === 'startlast') send({ op: 'resumeLast' });
    else if (a === 'out') sheet('Clock out?', '<button class="big stop" id="ok">Clock out now</button><button class="big" id="at">It stopped earlier…</button>', function (d) { d.querySelector('#ok').onclick = function () { closeSheet(); send({ op: 'stop' }); }; d.querySelector('#at').onclick = function () { closeSheet(); stopAt(); }; });
    else if (a === 'proj') projects(function (j) { var t = st.timer, l = st.last; var actId = t ? t.activity : l && l.activity; var ac = actId && act(actId); if (ac && (ac.project || j === 'shop')) send({ op: t ? 'switchJob' : 'start', jobId: j, activity: ac.id }); else { st.last = { jobId: j, activity: actId || '' }; save(); more(); } });
    else if (a === 'more') more();
    else if (a === 'still') { prefs.ack = { since: st.alerts[0].since, at: now() }; save(); render(); }
    else if (a === 'stopat') stopAt();
    else if (a === 'cncstart') { prefs.attended = document.getElementById('att').checked; sendMachine({ op: 'start', jobId: st.timer ? st.timer.jobId : st.last && st.last.jobId, attended: prefs.attended }); }
    else if (a === 'cncstop') sendMachine({ op: 'stop' });
    else if (a === 'wake') { prefs.wake = !prefs.wake; save(); if (prefs.wake) wake(); else if (wl) { wl.release(); wl = null; } render(); }
    else if (a === 'settings') settings();
  });
  setInterval(function () { var el = document.getElementById('el'); if (el && st && st.timer) el.textContent = hms(now() - st.timer.since); }, 1000);
  setInterval(function () { if (document.visibilityState === 'visible') flush(); }, 10000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { flush(); wake(); } });
  window.addEventListener('online', flush);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/clock/sw.js', { scope: '/clock' }).catch(function () {});
  theme(); render(); flush(); wake();
})();
</script></body></html>`;
}
