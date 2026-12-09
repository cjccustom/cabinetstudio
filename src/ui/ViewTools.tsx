// How to get around the view, in one line: the design status bar shows it. (The buttons that floated over
// the view moved to the design toolbar and the view's corner in CS-654 W2.)
/** One line on how to get around, for the corner of the view. */
export function navHint(view: string, pointer: 'mouse' | 'trackpad', mode: 'orbit' | 'pan', walk = false) {
  if (view === '3d' && walk) return 'Drag to look · tap the floor to walk · tap a cabinet to go to it';
  const zoom = pointer === 'trackpad' ? 'pinch to zoom, two-finger swipe to pan' : 'scroll to zoom at the cursor';
  if (view !== '3d') return `Drag to pan · ${zoom}`;
  const drag = mode === 'pan' ? 'Drag to pan · right-drag to pan' : 'Drag to orbit · Shift-drag or right-drag to pan';
  return `${drag} · ${zoom}`;
}
