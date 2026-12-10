// The app's icon glyphs (W7): one meaning per glyph, used the same way on every screen. check:workspace
// fails on a stray look-alike (✕, ✖, ✗, ✔, ⟳, ↻), so a new button reaches for one of these.
//   ×  remove or close          +  add                 ▾  opens a menu
//   ↺  back to the calculated value                    ⟲  reset the view (camera)
//   ⤢  frame the selection      ✎  rename              ✓  done / OK       ⚠  needs attention
// Icon-only buttons carry an aria-label and a tooltip in the registry's form (see actions.ts tooltip()).
export const glyph = { remove: '×', add: '+', menu: '▾', revert: '↺', resetView: '⟲', frame: '⤢', rename: '✎', ok: '✓', warn: '⚠' } as const;
export const strayGlyphs = /[✕✖✗✔⟳↻]/;
