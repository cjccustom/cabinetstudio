// Where the design is saved, always in sight: on this device (every change), and in the client's
// Dropbox folder (when saved). Unsaved Dropbox changes, a failed save or a device that can't keep a
// copy show here, and leaving the page with any of them asks first.
import { useEffect, useMemo } from 'react';
import { useLocalSave, useStore } from '../store';
import { saveToDropbox, sig, useDbx } from './Clients';
import { fromNewerApp } from '../model/schema';

export function SaveStatus() {
  const project = useStore((s) => s.project);
  const local = useLocalSave((s) => s.error);
  const elsewhere = useLocalSave((s) => s.elsewhere);
  const { busy, error, savedSig } = useDbx();
  const linked = !!project.dropbox;
  const dirty = useMemo(() => linked && sig(project) !== savedSig, [linked, project, savedSig]);
  const failed = linked && !!error && dirty;
  useEffect(() => {
    if (!dirty && !local) return;
    const stop = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [dirty, local]);
  return (
    <span className="save-status" role="status">
      {fromNewerApp(project) && <span className="warn-text" title="This copy won’t save over it: Save keeps your changes as a separate copy. Reload to get the newest Cabinet Studio and keep working on the original.">Newer design: read-only here</span>}
      {local && <span className="warn-text" title={local}>Not kept on this device</span>}
      {elsewhere && <span className="warn-text" title="Another window or tab saved this design after this one did. The next change here saves over it: keep working in one window, and reload the other.">Changed in another window</span>}
      {!linked ? <span className="muted" title="Kept on this device. Open or start a client to save it in Dropbox.">On this device</span>
        : busy ? <span className="muted">{busy}</span>
          : failed ? <button className="mini warn-btn" title={error} onClick={() => void saveToDropbox()}>Save failed · retry</button>
            : dirty ? <button className="mini" title="Changes since the last save to the client’s Dropbox folder" onClick={() => void saveToDropbox()}>Unsaved · Save</button>
              : project.dropbox!.stale?.length ? <button className="mini warn-btn" title={`Out of date: ${project.dropbox!.stale.join(', ')} didn’t save. The design did.`} onClick={() => void saveToDropbox()}>Documents out of date · retry</button>
                : <span className="muted" title={`${project.dropbox!.path}${project.dropbox!.via === 'connector' ? ' (saved through the Dropbox connector: checked, then written)' : ''}`}>Saved to Dropbox</span>}
    </span>
  );
}
