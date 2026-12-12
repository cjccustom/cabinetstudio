// Where the design is saved, always in sight: on this device (every change), and in the client's
// Dropbox folder (when saved). Unsaved Dropbox changes, a failed save or a device that can't keep a
// copy show here, and leaving the page with any of them asks first.
import { useEffect, useMemo } from 'react';
import { keepThisWindow, takeOtherWindow, useLocalSave, useStore } from '../store';
import { saveToDropbox, sig, useDbx } from './Clients';
import { fromNewerApp } from '../model/schema';

export function SaveStatus() {
  const project = useStore((s) => s.project);
  const local = useLocalSave((s) => s.error);
  const elsewhere = useLocalSave((s) => s.elsewhere);
  const blocked = useLocalSave((s) => s.blocked);
  const pending = useLocalSave((s) => s.pending);
  const held = useLocalSave((s) => s.held);
  const { busy, error, savedSig } = useDbx();
  const linked = !!project.dropbox;
  const dirty = useMemo(() => linked && sig(project) !== savedSig, [linked, project, savedSig]);
  const failed = linked && !!error && dirty;
  useEffect(() => {
    if (!dirty && !local && !blocked && !held) return;
    const stop = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [dirty, local, blocked, held]);
  return (
    <span className="save-status" role="status" data-saving={pending ? 'yes' : undefined}>
      {fromNewerApp(project) && <span className="warn-text" title="This copy won’t save over it: Save keeps your changes as a separate copy. Reload to get the newest Cabinet Studio and keep working on the original.">Newer design: read-only here</span>}
      {local && <span className="warn-text" title={local}>Not kept on this device</span>}
      {held && !local && <span className="warn-text" role="alert" title="This browser can’t coordinate saving between windows, so Cabinet Studio isn’t writing over the saved design. Your changes are kept as this window’s draft and come back when the design is opened again. To keep a file, copy it from Project file.">Saving paused · kept in this window</span>}
      {(elsewhere || blocked) && (
        <span className="save-conflict" role={blocked ? 'alert' : 'status'}>
          <span className="warn-text" title={blocked ? 'Another window or tab saved this design after this one did, so this window’s changes weren’t saved over it. They’re kept as a recovery copy until you choose.' : 'Another window or tab saved this design after this one did. A change here won’t save over it: choose which version to keep.'}>{blocked ? 'Changed in another window · not saved here' : 'Changed in another window'}</span>
          <button className="mini" title="Load the other window’s newer version. This window’s version is kept in Recovery copies." onClick={() => takeOtherWindow()}>Use the newer version</button>
          <button className="mini" title="Save this window’s version over the other window’s" onClick={() => { if (confirm('Save this window’s version over the one another window saved? The other window’s changes stay only in that window.')) keepThisWindow(); }}>Keep this window’s</button>
        </span>
      )}
      {!linked ? <span className="muted" title="Kept on this device. Open or start a client to save it in Dropbox.">On this device</span>
        : busy ? <span className="muted">{busy}</span>
          : failed ? <button className="mini warn-btn" title={error} onClick={() => void saveToDropbox()}>Save failed · retry</button>
            : dirty ? <button className="mini" title="Changes since the last save to the client’s Dropbox folder" onClick={() => void saveToDropbox()}>Unsaved · Save</button>
              : project.dropbox!.stale?.length ? <button className="mini warn-btn" title={`Out of date: ${project.dropbox!.stale.join(', ')} didn’t save. The design did.`} onClick={() => void saveToDropbox()}>Documents out of date · retry</button>
                : <span className="muted" title={`${project.dropbox!.path}${project.dropbox!.via === 'connector' ? ' (saved through the Dropbox connector: checked, then written)' : ''}`}>Saved to Dropbox</span>}
    </span>
  );
}
