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
      {fromNewerApp(project) && <span className="warn-text" title="Some of what it holds may not be understood by this copy; saving here can drop it. Reload to get the latest Cabinet Studio first.">Saved by a newer Cabinet Studio</span>}
      {local && <span className="warn-text" title={local}>Not kept on this device</span>}
      {!linked ? <span className="muted" title="Kept on this device. Open or start a client to save it in Dropbox.">On this device</span>
        : busy ? <span className="muted">{busy}</span>
          : failed ? <button className="mini warn-btn" title={error} onClick={() => void saveToDropbox()}>Save failed · retry</button>
            : dirty ? <button className="mini" title="Changes since the last save to the client’s Dropbox folder" onClick={() => void saveToDropbox()}>Unsaved · Save</button>
              : <span className="muted" title={project.dropbox!.path}>Saved to Dropbox</span>}
    </span>
  );
}
