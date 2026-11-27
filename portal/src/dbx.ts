// Dropbox, from the portal: Cody connects his Dropbox once (OAuth, through Dropbox's own sign-in
// page) and the portal keeps a refresh token in KV. Cabinet Studio's Dropbox connector can only
// write text files, so photos taken on the phone come here as bytes and the portal uploads them
// into the client's folder.
//
// Secrets in Cloudflare: DBX_APP_KEY and DBX_APP_SECRET from Cody's app at dropbox.com/developers
// (scoped access, Full Dropbox, permissions files.content.write and account_info.read).
import type { Env } from './store';
import { randomToken } from './store';

export interface DbxConn {
  refresh: string;
  access?: string; accessExp?: number;
  /** Who connected, and the namespace paths like /CJC/Jobs are relative to (a team space's root). */
  name?: string; email?: string;
  rootNs?: string; homeNs?: string;
  connectedAt: number;
}

export const dbxReady = (env: Env) => Boolean(env.DBX_APP_KEY && env.DBX_APP_SECRET);
export const dbxRedirect = (origin: string) => `${origin}/dropbox/callback`;
export const getDbx = async (env: Env) => (await env.PORTAL.get('dbx', 'json')) as DbxConn | null;
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';

/** Start connecting: a one-time state value, then Dropbox's sign-in page. */
export async function dbxConnectUrl(env: Env, origin: string): Promise<string> {
  const state = randomToken(18);
  await env.PORTAL.put(`dbxstate:${state}`, JSON.stringify(Date.now() + 10 * 60e3));
  const q = new URLSearchParams({ client_id: env.DBX_APP_KEY!, response_type: 'code', token_access_type: 'offline', redirect_uri: dbxRedirect(origin), state });
  return `https://www.dropbox.com/oauth2/authorize?${q}`;
}

async function tokenCall(env: Env, body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, { method: 'POST', headers: { authorization: `Basic ${btoa(`${env.DBX_APP_KEY}:${env.DBX_APP_SECRET}`)}`, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Dropbox sign-in failed: ${j.error_description || j.error || res.status}`);
  return j as { access_token: string; refresh_token?: string; expires_in: number };
}

/** Dropbox sends Cody back here after he approves. */
export async function dbxFinish(env: Env, url: URL): Promise<DbxConn> {
  const state = url.searchParams.get('state') || '';
  const exp = (await env.PORTAL.get(`dbxstate:${state}`, 'json')) as number | null;
  await env.PORTAL.delete(`dbxstate:${state}`);
  if (!exp || exp < Date.now()) throw new Error('That connect link expired. Start again from the Dropbox page.');
  if (url.searchParams.get('error')) throw new Error(`Dropbox said: ${url.searchParams.get('error_description') || url.searchParams.get('error')}`);
  const t = await tokenCall(env, { grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: dbxRedirect(url.origin) });
  if (!t.refresh_token) throw new Error('Dropbox didn’t give the portal lasting access. Try again.');
  const conn: DbxConn = { refresh: t.refresh_token, access: t.access_token, accessExp: Date.now() + (t.expires_in - 60) * 1000, connectedAt: Date.now() };
  // Team accounts keep shared folders like /CJC outside the member's home; paths are read from the root
  const acct = await api(conn, 'users/get_current_account', null);
  conn.name = acct.name?.display_name; conn.email = acct.email;
  conn.rootNs = acct.root_info?.root_namespace_id; conn.homeNs = acct.root_info?.home_namespace_id;
  await env.PORTAL.put('dbx', JSON.stringify(conn));
  return conn;
}

export const dbxDisconnect = (env: Env) => env.PORTAL.delete('dbx');

async function accessToken(env: Env, conn: DbxConn): Promise<string> {
  if (conn.access && (conn.accessExp ?? 0) > Date.now()) return conn.access;
  const t = await tokenCall(env, { grant_type: 'refresh_token', refresh_token: conn.refresh });
  conn.access = t.access_token; conn.accessExp = Date.now() + (t.expires_in - 60) * 1000;
  await env.PORTAL.put('dbx', JSON.stringify(conn));
  return conn.access;
}

const rootHeader = (conn: DbxConn): Record<string, string> =>
  conn.rootNs && conn.rootNs !== conn.homeNs ? { 'Dropbox-API-Path-Root': JSON.stringify({ '.tag': 'root', root: conn.rootNs }) } : {};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function api(conn: DbxConn, endpoint: string, body: unknown): Promise<any> {
  const res = await fetch(`https://api.dropboxapi.com/2/${endpoint}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${conn.access}`, ...(body === null ? {} : { 'content-type': 'application/json' }), ...rootHeader(conn) },
    body: body === null ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Dropbox: ${text.slice(0, 200) || res.status}`);
  return text ? JSON.parse(text) : {};
}

/** Header values must be ASCII; Dropbox wants anything else escaped. */
const asciiJson = (v: unknown) => JSON.stringify(v).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Where a folder is now, by its Dropbox id (it moves between stage folders); null if it's gone. */
export async function dbxWhere(env: Env, id: string): Promise<string | null> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  await accessToken(env, conn);
  try { const m = await api(conn, 'files/get_metadata', { path: id }); return m['.tag'] === 'folder' ? (m.path_display as string) : null; }
  catch { return null; }
}

/** Folders under a path whose name starts with the given text (a client's "Last, First"), with their ids. */
export async function dbxFindFolders(env: Env, under: string, startsWith: string): Promise<{ id: string; path: string }[]> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  await accessToken(env, conn);
  const r = await api(conn, 'files/search_v2', { query: startsWith, options: { path: under, filename_only: true, file_status: 'active', max_results: 50 } });
  const want = startsWith.toLowerCase();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((r.matches ?? []) as any[]).map((m) => m.metadata?.metadata).filter((m) => m?.['.tag'] === 'folder' && String(m.name).toLowerCase().startsWith(want)).map((m) => ({ id: m.id as string, path: m.path_display as string }));
}

/**
 * Upload one file into a folder, never replacing anything: a name already taken gets " (1)" and so on.
 * Dropbox makes the folder if it isn't there.
 */
export async function dbxUpload(env: Env, folder: string, name: string, bytes: Uint8Array): Promise<{ path: string; size: number }> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  const token = await accessToken(env, conn);
  const clean = (s: string) => s.replace(/[\\:*?"<>|]/g, '-').trim();
  const path = `/${folder.split('/').filter(Boolean).map(clean).join('/')}/${clean(name)}`;
  const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'Dropbox-API-Arg': asciiJson({ path, mode: 'add', autorename: true, mute: true }), ...rootHeader(conn) },
    body: bytes,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Dropbox didn’t take the file: ${text.slice(0, 200) || res.status}`);
  const j = JSON.parse(text) as { path_display: string; size: number };
  return { path: j.path_display, size: j.size };
}

/**
 * A large file (a video) in pieces: the first piece starts an upload session, the next ones add to
 * it, and the last one (with the folder and name) finishes it into the folder, never replacing a
 * file. Each call carries its own piece, so no one request is too big.
 */
export async function dbxChunk(env: Env, a: { session?: string; offset: number; bytes: Uint8Array; finish?: { folder: string; name: string } }): Promise<{ session: string; offset: number; path?: string; size?: number }> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  const token = await accessToken(env, conn);
  const call = async (endpoint: string, arg: unknown) => {
    const res = await fetch(`https://content.dropboxapi.com/2/files/${endpoint}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'Dropbox-API-Arg': asciiJson(arg), ...rootHeader(conn) },
      body: a.bytes,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Dropbox didn’t take that piece of the video: ${text.slice(0, 200) || res.status}`);
    return text ? JSON.parse(text) : {};
  };
  let session = a.session;
  if (!session) {
    if (a.offset !== 0) throw new Error('A new upload has to start at the beginning of the file.');
    if (a.finish) {
      // Small enough to go in one piece
      const r = await dbxUpload(env, a.finish.folder, a.finish.name, a.bytes);
      return { session: '', offset: a.bytes.length, ...r };
    }
    const r = await call('upload_session/start', { close: false });
    return { session: r.session_id, offset: a.bytes.length };
  }
  if (a.finish) {
    const clean = (s: string) => s.replace(/[\\:*?"<>|]/g, '-').trim();
    const path = `/${a.finish.folder.split('/').filter(Boolean).map(clean).join('/')}/${clean(a.finish.name)}`;
    const r = await call('upload_session/finish', { cursor: { session_id: session, offset: a.offset }, commit: { path, mode: 'add', autorename: true, mute: true } });
    return { session, offset: a.offset + a.bytes.length, path: r.path_display, size: r.size };
  }
  await call('upload_session/append_v2', { cursor: { session_id: session, offset: a.offset }, close: false });
  return { session, offset: a.offset + a.bytes.length };
}

/* ---------- A job's text files, saved in place so Dropbox keeps their history ---------- */

/** The design file changed in Dropbox since the revision the app last had: saved from somewhere else. */
export const CONFLICT = 'CONFLICT';
/** Where client folders live (Cabinet Studio's JOBS_ROOT): stage folder, then the client's folder. */
export const JOBS_ROOT = '/CJC/Jobs';
/** The only files these tools touch: the ones Cabinet Studio keeps in a client's folder. */
export const JOB_TEXT_FILES = ['Cabinet Studio design.json', 'Client info.md', 'Quote and purchase agreement.html', 'Orders.md'];
/**
 * A job text file's path, checked: inside a client's folder under the Jobs folder (stage/client/file, or
 * one level more for a stage folder's own subfolders; no . or .. steps) and one of Cabinet Studio's own job files. Anything
 * else in the Dropbox can't be read or written through these tools.
 */
export const textPath = (path: string) => {
  const parts = path.split('/');
  const root = JOBS_ROOT.split('/');
  // Dropbox paths aren't case sensitive; a stage folder may hold one level of its own (Completed/2025)
  const inJobs = path.toLowerCase().startsWith(`${JOBS_ROOT.toLowerCase()}/`) && (parts.length === root.length + 3 || parts.length === root.length + 4);
  const steps = parts.slice(root.length);
  if (!inJobs || steps.some((x) => !x.trim() || x === '.' || x === '..')) throw new Error(`Only files in a client’s folder under ${JOBS_ROOT} (stage/client/file) can be saved or read this way.`);
  if (!JOB_TEXT_FILES.includes(steps[steps.length - 1])) throw new Error(`Only Cabinet Studio’s job files (${JOB_TEXT_FILES.join(', ')}) can be saved or read this way.`);
  return path;
};

/**
 * Save a text file over itself, so Dropbox keeps every version in its history. With `rev`, only if the
 * file there is still that revision (else CONFLICT, nothing written); without one, it's written over
 * whatever is there (or made new).
 */
export async function dbxSaveText(env: Env, path: string, content: string, rev?: string): Promise<{ path: string; rev: string; server_modified: string; size: number }> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  const token = await accessToken(env, conn);
  const mode = rev ? { '.tag': 'update', update: rev } : { '.tag': 'overwrite' };
  const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'Dropbox-API-Arg': asciiJson({ path: textPath(path), mode, autorename: false, mute: true, strict_conflict: true }), ...rootHeader(conn) },
    body: new TextEncoder().encode(content),
  });
  const text = await res.text();
  if (res.status === 409 && /conflict/i.test(text)) throw new Error(`${CONFLICT}: the file in Dropbox has changed since revision ${rev}.`);
  if (!res.ok) throw new Error(`Dropbox didn’t take the file: ${text.slice(0, 200) || res.status}`);
  const j = JSON.parse(text) as { path_display: string; rev: string; server_modified: string; size: number };
  return { path: j.path_display, rev: j.rev, server_modified: j.server_modified, size: j.size };
}

/** A file's saved versions in Dropbox, newest first. */
export async function dbxRevisions(env: Env, path: string, limit = 25): Promise<{ rev: string; server_modified: string; size: number }[]> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  await accessToken(env, conn);
  const r = await api(conn, 'files/list_revisions', { path: textPath(path), mode: 'path', limit: Math.min(100, Math.max(1, limit)) });
  return ((r.entries ?? []) as { rev: string; server_modified: string; size: number }[]).map((e) => ({ rev: e.rev, server_modified: e.server_modified, size: e.size }));
}

/** One saved version of a text file, by its revision. */
export async function dbxReadRevision(env: Env, path: string, rev: string): Promise<{ rev: string; content: string }> {
  const conn = await getDbx(env);
  if (!conn) throw new Error('Dropbox isn’t connected to the portal yet. Open the portal’s /dropbox page to connect it.');
  const token = await accessToken(env, conn);
  textPath(path);
  if (!/^[0-9a-f]{9,}$/i.test(rev)) throw new Error('That isn’t a Dropbox revision.');
  // A revision is read by itself (rev:...), which would reach any file: only one of this file's own will do
  if (!(await dbxRevisions(env, path, 100)).some((r) => r.rev === rev)) throw new Error('That revision isn’t one of this file’s.');
  const res = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'Dropbox-API-Arg': asciiJson({ path: `rev:${rev}` }), ...rootHeader(conn) },
  });
  if (!res.ok) throw new Error(`Dropbox couldn’t find that version: ${(await res.text()).slice(0, 200) || res.status}`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > 5e6) throw new Error('That version is over 5 MB.');
  return { rev, content: await res.text() };
}
