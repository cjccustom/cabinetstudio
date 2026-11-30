import type { Store } from '../portal/src/clockCore';
import type { TransactionalStore } from '../portal/src/clockDevices';

export function clockFixtureStore(
  m = new Map<string, unknown>(),
  afterCommit: () => void = () => {},
  beforeWrite: (key: string) => void = () => {},
): TransactionalStore & { m: Map<string, unknown> } {
  const access = (map: Map<string, unknown>, save: () => void): Store => ({
    async get<T>(key: string) { return structuredClone(map.get(key)) as T | undefined; },
    async put<T>(key: string, value: T) {
      beforeWrite(key);
      map.set(key, structuredClone(value));
      save();
    },
    async delete(key: string) {
      beforeWrite(key);
      const deleted = map.delete(key);
      save();
      return deleted;
    },
    async list<T>({ prefix }: { prefix: string }) {
      const rows = [...map].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      return new Map(rows.map(([key, value]) => [key, structuredClone(value) as T]));
    },
  });
  return {
    m,
    ...access(m, afterCommit),
    async transaction<T>(run: (store: Store) => Promise<T>) {
      const draft = new Map(m);
      const result = await run(access(draft, () => {}));
      m.clear();
      for (const [key, value] of draft) m.set(key, value);
      afterCommit();
      return result;
    },
  };
}
