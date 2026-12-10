// The keyboard shortcut sheet (? or ⌘K › Keyboard shortcuts): built from the action list, so a key shown here
// is the key that runs it, and the same key appears in that action's tooltip, menu row and context menu row.
import { useEffect, useRef } from 'react';
import { shortcutSheet } from './actions';

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { close.current?.focus(); }, []);
  const sheet = shortcutSheet();
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal keys-sheet" role="dialog" aria-modal="true" aria-labelledby="keys-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="keys-title">Keyboard shortcuts</h2>
        <p className="hint">Single-letter keys work in Design when you aren't typing in a field. Everything here is also in ⌘K search.</p>
        <div className="keys-grid">
          {sheet.map((g) => (
            <section key={g.group} aria-label={g.group}>
              <h3>{g.group}</h3>
              <dl>{g.rows.map((r) => <div key={g.group + r.label} className="keys-row"><dt>{r.label}</dt><dd><kbd>{r.key}</kbd></dd></div>)}</dl>
            </section>
          ))}
        </div>
        <div className="modal-actions"><button ref={close} onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
