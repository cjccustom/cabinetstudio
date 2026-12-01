// Where the categorization rules and the pending bank-feed lines are kept: this computer only, like the
// expense review (expenseStore.ts): never the shop's shared data or any cloud store. A failed save says so;
// a save over a newer one from another window is refused and the newer one shown; it can all be deleted.
import { create } from 'zustand';
import type { CategoryRule, OwnAccounts } from '../model/categoryRules';
import { emptyPending, type PendingReview } from '../model/bankFeed';

export const RULES_KEY = 'cabinet-studio.bank-rules.private.v1';
export interface RulesData { rules: CategoryRule[]; pending: PendingReview; own: OwnAccounts }
export const emptyRules = (): RulesData => ({ rules: [], pending: emptyPending(), own: { bank: [], cards: [] } });

interface Stored { rev: number; savedAt: number; data: RulesData }
interface State { data: RulesData; rev: number; error: string | null }
export const useBankRules = create<State>(() => ({ data: emptyRules(), rev: 0, error: null }));

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const storage = (): Store | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
function read(s: Store): Stored | null {
  const raw = s.getItem(RULES_KEY);
  if (!raw) return null;
  const d = JSON.parse(raw) as Stored;
  if (!d || typeof d.rev !== 'number' || !Array.isArray(d.data?.rules)) throw new Error('bad');
  return d;
}

export function loadBankRules(s: Store | null = storage()) {
  if (!s) { useBankRules.setState({ error: 'This browser isn’t letting Cabinet Studio keep data, so rules can’t be saved here.' }); return; }
  try { const d = read(s); useBankRules.setState({ data: d?.data ?? emptyRules(), rev: d?.rev ?? 0, error: null }); }
  catch { useBankRules.setState({ error: 'The saved rules couldn’t be read. They haven’t been changed; delete them to start again.' }); }
}

export function saveBankRules(data: RulesData, s: Store | null = storage()): boolean {
  const { rev } = useBankRules.getState();
  if (!s) { useBankRules.setState({ error: 'Not saved: this browser isn’t letting Cabinet Studio keep data.' }); return false; }
  try {
    const cur = read(s);
    if ((cur?.rev ?? 0) !== rev) { useBankRules.setState({ data: cur?.data ?? emptyRules(), rev: cur?.rev ?? 0, error: 'Not saved: changed in another window. That version is shown now; make the change again.' }); return false; }
    const next: Stored = { rev: rev + 1, savedAt: Date.now(), data };
    s.setItem(RULES_KEY, JSON.stringify(next));
    useBankRules.setState({ data, rev: next.rev, error: null });
    return true;
  } catch { useBankRules.setState({ error: 'Not saved: this computer’s storage refused it (full or blocked). What’s shown is what was saved last.' }); return false; }
}

export function deleteBankRules(s: Store | null = storage()) {
  try { s?.removeItem(RULES_KEY); useBankRules.setState({ data: emptyRules(), rev: 0, error: null }); } catch { useBankRules.setState({ error: 'Couldn’t delete the saved rules.' }); }
}

let listening = false;
export function startBankRules() {
  loadBankRules();
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('storage', (e) => { if (e.key === RULES_KEY) loadBankRules(); });
}
