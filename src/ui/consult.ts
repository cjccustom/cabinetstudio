// W9: shared state for the consultation exchange: opening the review (Clients › the job) from elsewhere (the
// outline's room menu, ⌘K), the folder opened this session, and the reference-scan settings in Design.
// Memory only: nothing here is stored, and reloading forgets it. The project file keeps only the room binding.
import { create } from 'zustand';
import { useStore } from '../store';
import type { ExchangeFile, ExchangeWorkspace, ReturnPreview } from '../exchange/port';
import type { AlignChoice } from '../exchange/reference';

export type ExchangeApi = typeof import('../exchange/port') & typeof import('../exchange/reference') & typeof import('../exchange/apply') & typeof import('../exchange/roomState');
// The exchange code is loaded the first time it is used, so with the feature off it never runs
let loading: Promise<ExchangeApi> | null = null;
export const loadExchange = () => (loading ??= Promise.all([import('../exchange/port'), import('../exchange/reference'), import('../exchange/apply'), import('../exchange/roomState')]).then(([a, b, c, d]) => ({ ...a, ...b, ...c, ...d }) as ExchangeApi));

const MAX = 256 * 1024 * 1024;
/** The picked files, read into memory, refused before reading when they total more than 256 MB (see the W9 notes). */
export async function readPicked(list: FileList | null): Promise<ExchangeFile[]> {
  const files = [...(list ?? [])];
  if (files.reduce((n, f) => n + f.size, 0) > MAX) throw new Error('These files are larger than 256 MB; open them in Cabinet Studio Exchange.');
  return Promise.all(files.map(async (f) => ({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}

interface ConsultState {
  /** Bumped each time it's asked for, so the section opens and scrolls into view again. */
  ask: number;
  /** The room whose records to show first (a desktop room id), or null for the whole job. */
  room: string | null;
  show: (room: string | null) => void;
  clearRoom: () => void;
  /** The exchange folder opened this session, and a return previewed against it. */
  ws: ExchangeWorkspace | null;
  preview: ReturnPreview | null;
  /** The exchange code, once loaded (the overlay and the Design panel call it synchronously). */
  api: ExchangeApi | null;
  setWs: (ws: ExchangeWorkspace | null) => void;
  setPreview: (preview: ReturnPreview | null) => void;
  /** Read a picked folder and open it as the exchange workspace. Throws the reason it can't. */
  openFolder: (list: FileList | null) => Promise<ExchangeWorkspace | null>;
  /** Reference scan in Design: shown or not, which revision (latest when null), and the alignment. */
  reference: { show: boolean; revision: string | null; align: AlignChoice };
  setReference: (patch: Partial<ConsultState['reference']>) => void;
}
export const useConsult = create<ConsultState>((set, get) => ({
  ask: 0,
  room: null,
  show: (room) => { set({ ask: get().ask + 1, room }); useStore.getState().setMode('clients'); },
  clearRoom: () => set({ room: null }),
  ws: null,
  preview: null,
  api: null,
  setWs: (ws) => set({ ws, preview: null }),
  setPreview: (preview) => set({ preview }),
  openFolder: async (list) => {
    const files = await readPicked(list);
    if (!files.length) return null;
    const api = await loadExchange();
    const name = files[0].path.includes('/') ? files[0].path.split('/')[0] : 'Exchange folder';
    const ws = api.openWorkspace(name, files);
    // A new folder: the revision picked in the old one means nothing here
    set({ api, ws, preview: null, reference: { ...get().reference, revision: null } });
    return ws;
  },
  reference: { show: false, revision: null, align: { mode: 'fit', quarter: 0 } },
  setReference: (patch) => set({ reference: { ...get().reference, ...patch } }),
}));
