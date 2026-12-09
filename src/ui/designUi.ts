// Which design popover is open (the Add palette, Capture, the issue list): one at a time. The A key and the
// toolbar both open the palette through here.
import { create } from 'zustand';

export type DesignPop = null | 'add' | 'capture' | 'issues';
export const useDesignUi = create<{ pop: DesignPop; setPop: (p: DesignPop) => void }>((set) => ({
  pop: null,
  setPop: (pop) => set({ pop }),
}));
