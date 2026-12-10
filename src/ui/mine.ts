// Save a cabinet to My cabinets (the shop's reusable cabinets) from anywhere: the context menu, the library.
// The inspector's own "Save to My cabinets" form does the same with a name box.
import type { Cabinet } from '../model/types';
import { saveCabinet, useShop } from '../shop/shop';
import { fmt } from '../units';
import { uid } from '../model/defaults';
import { askConfirm } from './Confirm';

export const defaultMineName = (cab: Cabinet) => `${cab.kind[0].toUpperCase()}${cab.kind.slice(1)} ${fmt(cab.width)} wide`;

/** Ask for a name, confirm replacing one of the same name, save. The saved name, or null if cancelled. */
export async function saveToMine(cab: Cabinet): Promise<string | null> {
  const n = window.prompt('Save to My cabinets as:', defaultMineName(cab))?.trim();
  if (!n) return null;
  const same = Object.values(useShop.getState().cabinets).find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (same && !(await askConfirm(`Replace “${same.name}” in My cabinets with this one?`, 'Replace'))) return null;
  await saveCabinet({ id: same?.id ?? uid('mycab'), name: n, cab: JSON.parse(JSON.stringify(cab)), updatedAt: Date.now() });
  return n;
}
