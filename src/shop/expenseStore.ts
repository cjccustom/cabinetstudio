// Where the expense review is kept: this computer only. The files behind it hold payees, memos and
// account details, so the review never goes to the shop's shared database, the artifact's data or any
// cloud store; there's no setting here that sends it anywhere. It lives in this browser's local storage
// under its own key, apart from the shop's data (and so out of shop backups and syncing).
//
// Saving says so when it fails (storage blocked or full), and the screen keeps showing what was saved
// last, not what wasn't. Two windows can't overwrite each other: every save carries the revision it was
// based on, and a save over a newer revision (another window saved first) is refused and the newer one
// loaded, so nothing is lost silently. The owner can delete it all from this computer.
import { create } from 'zustand';
import type { ExpenseReview } from '../model/expenseReview';

export const EXPENSE_KEY = 'cabinet-studio.expense-review.private.v1';

interface Stored { rev: number; savedAt: number; review: ExpenseReview }
interface ExpenseState { review: ExpenseReview | null; rev: number; error: string | null; notice: string | null }

export const useExpenses = create<ExpenseState>(() => ({ review: null, rev: 0, error: null, notice: null }));

/** Storage that may be missing or throw (private windows, blocked site data). */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const storage = (): Store | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

function readStored(s: Store | null): Stored | null {
  if (!s) return null;
  const raw = s.getItem(EXPENSE_KEY);
  if (!raw) return null;
  const d = JSON.parse(raw) as Stored;
  if (!d || typeof d.rev !== 'number' || !d.review?.workspace) throw new Error('bad');
  return d;
}

/** Load what's saved on this computer. */
export function loadExpenses(s: Store | null = storage()) {
  try {
    const d = readStored(s);
    useExpenses.setState({ review: d?.review ?? null, rev: d?.rev ?? 0, error: s ? null : 'This browser isn’t letting Cabinet Studio keep data, so the expense review can’t be saved here.' });
  } catch {
    useExpenses.setState({ review: null, rev: 0, error: 'The saved expense review couldn’t be read. It hasn’t been changed; delete it to start again.' });
  }
}

/** Save, based on the revision on screen. False (with the reason shown) if it wasn't saved. */
export function saveExpenses(review: ExpenseReview, s: Store | null = storage()): boolean {
  const { rev } = useExpenses.getState();
  if (!s) { useExpenses.setState({ error: 'Not saved: this browser isn’t letting Cabinet Studio keep data.' }); return false; }
  try {
    const cur = readStored(s);
    if ((cur?.rev ?? 0) !== rev) {
      useExpenses.setState({ review: cur?.review ?? null, rev: cur?.rev ?? 0, error: 'Not saved: the review was changed in another window. That version is shown now; make the change again.' });
      return false;
    }
    const next: Stored = { rev: rev + 1, savedAt: Date.now(), review };
    s.setItem(EXPENSE_KEY, JSON.stringify(next));
    useExpenses.setState({ review, rev: next.rev, error: null });
    return true;
  } catch {
    useExpenses.setState({ error: 'Not saved: this computer’s storage refused it (full or blocked). What’s shown is what was saved last.' });
    return false;
  }
}

/** Delete the review from this computer. */
export function deleteExpenses(s: Store | null = storage()): boolean {
  try { s?.removeItem(EXPENSE_KEY); useExpenses.setState({ review: null, rev: 0, error: null, notice: 'The expense review was deleted from this computer.' }); return true; }
  catch { useExpenses.setState({ error: 'Couldn’t delete the expense review from this browser’s storage.' }); return false; }
}

let listening = false;
/** Load, and follow saves made in other windows. */
export function startExpenses() {
  loadExpenses();
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('storage', (e) => { if (e.key === EXPENSE_KEY) loadExpenses(); });
}
