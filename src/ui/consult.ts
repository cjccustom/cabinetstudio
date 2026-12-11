// W9: opening the consultation review (Clients › the job) from elsewhere: the outline's room menu and ⌘K.
import { create } from 'zustand';
import { useStore } from '../store';
import type { ExchangeWorkspace, ReturnPreview } from '../exchange/port';

interface ConsultState {
  /** Bumped each time it's asked for, so the section opens and scrolls into view again. */
  ask: number;
  /** The room whose records to show first (a desktop room id), or null for the whole job. */
  room: string | null;
  show: (room: string | null) => void;
  clearRoom: () => void;
  /** The exchange folder opened this session, and a return previewed against it: memory only, never stored,
   *  kept here so moving between workspaces doesn't drop them. Reloading forgets them. */
  ws: ExchangeWorkspace | null;
  preview: ReturnPreview | null;
  setWs: (ws: ExchangeWorkspace | null) => void;
  setPreview: (preview: ReturnPreview | null) => void;
}
export const useConsult = create<ConsultState>((set, get) => ({
  ask: 0,
  room: null,
  show: (room) => { set({ ask: get().ask + 1, room }); useStore.getState().setMode('clients'); },
  clearRoom: () => set({ room: null }),
  ws: null,
  preview: null,
  setWs: (ws) => set({ ws, preview: null }),
  setPreview: (preview) => set({ preview }),
}));
