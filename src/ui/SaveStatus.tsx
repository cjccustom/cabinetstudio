// Save status: the artifact's saved copy (survives the browser quitting), the browser draft where there is none, and the separate Dropbox save.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { keepThisWindow, takeOtherWindow, useLocalSave, useStore } from '../store';
import { saveToDropbox, sig, useDbx } from './Clients';
import { fromNewerApp } from '../model/schema';
import { keepThisDevice, openSavedCopy, retryArtifactSave, useArtifactSave } from '../artifactSave';

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** A choice that replaces saved work, confirmed in the page (Safari doesn't reliably show confirm() from a cross-site frame). */
function Confirmed({ label, title, ask, yes, run }: { label: string; title: string; ask: string; yes: string; run: () => void }): ReactNode {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="mini" title={title} onClick={() => setAsking(true)}>{label}</button>;
  return <span className="confirm-inline" role="alertdialog" aria-label={ask}><span className="warn-text">{ask}</span><button className="mini warn-btn" onClick={() => { setAsking(false); run(); }}>{yes}</button><button className="mini" onClick={() => setAsking(false)}>Cancel</button></span>;
}

/** The copy kept in the artifact (survives the browser quitting), when this view has one (artifactSave.ts). */
function ArtifactCopy() {
  const { state, at, error, other } = useArtifactSave();
  if (state === 'off') return null;
  if (state === 'starting') return <span className="muted" data-artifact-save={state}>Opening saved copy…</span>;
  if (state === 'saving') return <span className="muted" data-artifact-save={state} title="This change is on this device. It is being saved to the artifact, which keeps it after the browser quits.">Saving…</span>;
  if (state === 'saved') return <span className="muted" data-artifact-save={state} title={`Saved in this artifact at ${clock(at)}. It stays saved after the browser quits.`}>Saved</span>;
  if (state === 'failed') return <button className="mini warn-btn" data-artifact-save={state} role="alert" title={`${error} This change is only on this device, which may not keep it after the browser quits.`} onClick={() => retryArtifactSave()}>Not saved · retry</button>;
  return (
    <span className="save-conflict" role="alert" data-artifact-save={state}>
      <span className="warn-text" title={state === 'damaged' ? 'The copy saved in the artifact didn’t check out, so it wasn’t opened. This device’s version is open.' : `Another device saved a different version${other ? ` at ${clock(other.at)}` : ''}. Neither was saved over the other.`}>{state === 'damaged' ? 'Saved copy unreadable' : 'Saved from another device'}</span>
      {state === 'conflict' && <button className="mini" title="Open the version saved from the other device. This device’s version is kept in Recovery copies." onClick={() => void openSavedCopy()}>Open that version</button>}
      <Confirmed label="Keep this device’s" title="Save this device’s version to the artifact, over the other one" ask="Replace the artifact’s saved copy with this device’s version?" yes="Replace it" run={() => void keepThisDevice()} />
    </span>
  );
}

export function SaveStatus() {
  const project = useStore((s) => s.project);
  const local = useLocalSave((s) => s.error);
  const elsewhere = useLocalSave((s) => s.elsewhere);
  const blocked = useLocalSave((s) => s.blocked);
  const pending = useLocalSave((s) => s.pending);
  const held = useLocalSave((s) => s.held);
  const artifact = useArtifactSave((s) => s.state);
  const { busy, error, savedSig } = useDbx();
  const linked = !!project.dropbox;
  const dirty = useMemo(() => linked && sig(project) !== savedSig, [linked, project, savedSig]);
  const failed = linked && !!error && dirty;
  useEffect(() => {
    const unsaved = artifact === 'saving' || artifact === 'failed' || artifact === 'starting';
    if (!dirty && !local && !blocked && !held && !unsaved) return;
    const stop = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [dirty, local, blocked, held, artifact]);
  return (
    <span className="save-status" role="status" data-saving={pending ? 'yes' : undefined}>
      {fromNewerApp(project) && <span className="warn-text" title="This copy won’t save over it: Save keeps your changes as a separate copy. Reload to get the newest Cabinet Studio and keep working on the original.">Newer design: read-only here</span>}
      {local && <span className="warn-text" title={local}>Not kept on this device</span>}
      {held && !local && <span className="warn-text" role="alert" title="This browser can’t coordinate saving between windows. Download a project copy from Project file before closing.">Saving paused · kept in this window</span>}
      {(elsewhere || blocked) && (
        <span className="save-conflict" role={blocked ? 'alert' : 'status'}>
          <span className="warn-text" title={blocked ? 'Another window or tab saved this design after this one did, so this window’s changes weren’t saved over it. They’re kept as a recovery copy until you choose.' : 'Another window or tab saved this design after this one did. A change here won’t save over it: choose which version to keep.'}>{blocked ? 'Changed in another window · not saved here' : 'Changed in another window'}</span>
          <button className="mini" title="Load the other window’s newer version. This window’s version is kept in Recovery copies." onClick={() => takeOtherWindow()}>Use the newer version</button>
          <Confirmed label="Keep this window’s" title="Save this window’s version over the other window’s" ask="Save over the other window’s version? Its changes stay only in that window." yes="Save over it" run={() => void keepThisWindow()} />
        </span>
      )}
      <ArtifactCopy />
      {/* With the artifact's saved copy (artifactSave.ts) its status above is the save acknowledgment; without it, the browser draft's (Codex d441b96) */}
      {!linked ? (artifact !== 'off' || local || held || elsewhere || blocked ? null
        : pending ? <span className="muted">Saving browser draft…</span>
          : window.self !== window.top
            ? <span className="muted" title="This browser draft can disappear when the browser closes. Use Project file to download a copy.">Browser draft · download to keep</span>
            : <span className="muted" title="This browser holds the working copy. Use Project file to download a backup.">Browser working copy</span>)
        : busy ? <span className="muted">{busy}</span>
          : failed ? <button className="mini warn-btn" title={error} onClick={() => void saveToDropbox()}>Save failed · retry</button>
            : dirty ? <button className="mini" title="Changes since the last save to the client’s Dropbox folder" onClick={() => void saveToDropbox()}>Unsaved · Save</button>
              : project.dropbox!.stale?.length ? <button className="mini warn-btn" title={`Out of date: ${project.dropbox!.stale.join(', ')} didn’t save. The design did.`} onClick={() => void saveToDropbox()}>Documents out of date · retry</button>
                : <span className="muted" title={`${project.dropbox!.path}${project.dropbox!.via === 'connector' ? ' (saved through the Dropbox connector: checked, then written)' : ''}`}>Saved to Dropbox</span>}
    </span>
  );
}
