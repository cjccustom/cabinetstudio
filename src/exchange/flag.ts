// W9: the consultation exchange is off unless it is turned on in Settings, on this device. With it off,
// nothing of the exchange shows and the exchange code is never run. Kept apart from the layout preferences,
// so "Reset layout" doesn't change which features are on.
import { create } from 'zustand';

export const FEATURES_KEY = 'cabinet-studio.features.v1';

function load(): boolean {
  try { const v = JSON.parse(localStorage.getItem(FEATURES_KEY) ?? '{}'); return v?.exchange === true; } catch { return false; }
}

export const useExchangeFlag = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: typeof localStorage === 'undefined' ? false : load(),
  set: (on) => {
    try { localStorage.setItem(FEATURES_KEY, JSON.stringify({ exchange: on })); } catch { /* storage blocked: this session only */ }
    set({ on });
  },
}));
