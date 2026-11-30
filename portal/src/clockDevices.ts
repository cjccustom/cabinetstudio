// Pairing, authorized devices, and their push registrations share the clock's durable storage.
import { ClockError, type Store } from './clockCore';
import { randomToken, sha256 } from './store';
import type { ApnsToken } from './apns';

export interface TransactionalStore extends Store {
  transaction<T>(run: (store: Store) => Promise<T>): Promise<T>;
}

export interface ClockDevice {
  label: string;
  kind: 'kiosk' | 'ios' | 'other';
  createdAt: number;
  lastSeen?: number;
}

const DEVICE = 'device:';
const PAIR = 'pair:';
const PUSH = 'push:';
const FAILURES = 'pair-failures';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIR_LIFETIME = 15 * 60e3;
const HOUR = 3600e3;

type DeviceRecord = ClockDevice & { hour?: number; requests?: number };
type PairRecord = { label: string; expires: number };
type FailedAttempts = { window: number; total: number; sources: Record<string, number> };

export const deviceHash = (token: string) => sha256('cjc-clock:' + token);

export class ClockDevices {
  constructor(private storage: TransactionalStore, private now: () => number) {}

  async issue(label: string) {
    const now = this.now();
    const code = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
    const key = PAIR + await sha256(code);
    const expires = now + PAIR_LIFETIME;
    await this.storage.transaction(async (tx) => {
      const pending = await tx.list<PairRecord>({ prefix: PAIR });
      for (const [id, record] of pending) {
        if (record.expires <= now) {
          await tx.delete(id);
          pending.delete(id);
        }
      }
      if (pending.size >= 20 || pending.has(key)) throw new ClockError('Too many outstanding codes. Try again later.', 429);
      await tx.put(key, { label: label.slice(0, 40) || 'Device', expires });
    });
    return { code, expires };
  }

  async pair(input: string, kind: string, label: string | undefined, ip: string) {
    const now = this.now();
    const code = input.slice(0, 32).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const key = code.length === 8 ? PAIR + await sha256(code) : undefined;
    const source = await sha256(ip);
    const token = key ? randomToken(32) : undefined;
    const hash = token ? await deviceHash(token) : undefined;
    const window = Math.floor(now / PAIR_LIFETIME);
    const result = await this.storage.transaction(async (tx) => {
      const previous = await tx.get<FailedAttempts>(FAILURES);
      const attempts: FailedAttempts = previous?.window === window ? previous : { window, total: 0, sources: {} };
      const failures = attempts.sources[source] ?? 0;
      if (failures >= 8 || attempts.total >= 100) return { limited: true };
      const record = key ? await tx.get<PairRecord>(key) : undefined;
      if (!record || record.expires <= now || !key || !hash || !token) {
        attempts.total++;
        attempts.sources[source] = failures + 1;
        await tx.put(FAILURES, attempts);
        return { token: null };
      }
      await tx.delete(key);
      await tx.put(DEVICE + hash, {
        label: (label || record.label).slice(0, 40),
        kind: kind === 'kiosk' || kind === 'ios' ? kind : 'other',
        createdAt: now,
      } satisfies DeviceRecord);
      return { token };
    });
    if (result.limited) throw new ClockError('Too many pairing attempts. Try again later.', 429);
    return result.token;
  }

  // The caller serializes authorization and its operation with admin revocation.
  async authorize(hash: string) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new ClockError('This device isn’t paired (or was removed). Pair it again.', 401);
    const key = DEVICE + hash;
    const record = await this.storage.get<DeviceRecord>(key);
    if (!record) throw new ClockError('This device isn’t paired (or was removed). Pair it again.', 401);
    const now = this.now();
    const hour = Math.floor(now / HOUR);
    const requests = record.hour === hour ? record.requests ?? 0 : 0;
    if (requests >= 600) throw new ClockError('Too many requests this hour.', 429);
    await this.storage.put(key, { ...record, hour, requests: requests + 1, lastSeen: record.hour === hour ? record.lastSeen : now });
    return record;
  }

  async list() {
    return [...await this.storage.list<DeviceRecord>({ prefix: DEVICE })].map(([key, { label, kind, createdAt, lastSeen }]) => ({
      id: key.slice(DEVICE.length, DEVICE.length + 12), label, kind, createdAt, lastSeen,
    }));
  }

  async revoke(id: string) {
    if (id !== 'all' && !/^[a-f0-9]{8,12}$/.test(id)) return 0;
    return this.storage.transaction(async (tx) => {
      const devices = await tx.list<DeviceRecord>({ prefix: DEVICE + (id === 'all' ? '' : id) });
      for (const key of devices.keys()) {
        await tx.delete(key);
        for (const push of (await tx.list({ prefix: PUSH + key.slice(DEVICE.length) + ':' })).keys()) await tx.delete(push);
      }
      if (id === 'all') {
        for (const code of (await tx.list({ prefix: PAIR })).keys()) await tx.delete(code);
      }
      return devices.size;
    });
  }

  async registerPush(hash: string, args: Record<string, unknown>) {
    const token = args.token;
    const kind = args.kind === 'activity' ? 'activity' : 'start';
    const activityId = kind === 'activity' && typeof args.activityId === 'string' ? args.activityId.slice(0, 80) : undefined;
    if (typeof token !== 'string' || !/^[0-9a-f]{32,200}$/i.test(token) || (kind === 'activity' && !activityId)) throw new ClockError('Bad token', 400);
    const prefix = PUSH + hash + ':';
    const key = prefix + kind + (activityId ? ':' + activityId : '');
    await this.storage.transaction(async (tx) => {
      const tokens = await tx.list<ApnsToken>({ prefix: prefix + 'activity:' });
      if (kind === 'activity' && !tokens.has(key) && tokens.size >= 8) {
        const [oldest] = [...tokens].sort(([, a], [, b]) => a.updatedAt - b.updatedAt)[0];
        await tx.delete(oldest);
      }
      const existing = await tx.get<ApnsToken>(key);
      // A token may be observed repeatedly or rotate while the same timer is running.
      await tx.put(key, { kind, token, activityId, sandbox: args.sandbox === true, device: hash, updatedAt: this.now(), startedSession: existing?.startedSession } satisfies ApnsToken);
    });
  }

  pushTokens() { return this.storage.list<ApnsToken>({ prefix: PUSH }); }

  async finishPush(key: string, token: ApnsToken, result: 'remove' | number) {
    // A registration can change while the provider response is pending.
    const current = await this.storage.get<ApnsToken>(key);
    if (!current || current.token !== token.token || current.sandbox !== token.sandbox) return;
    if (result === 'remove') await this.storage.delete(key);
    else await this.storage.put(key, { ...current, startedSession: result });
  }
}
