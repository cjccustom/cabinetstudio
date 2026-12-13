import { useEffect, useRef, useState } from 'react';
import { clearSent, startShop, useShop } from '../shop/shop';
import { BACKUP_KEY, useStore } from '../store';
import { FileButton } from './FileButton';
import type { Project } from '../model/types';
import { listSnapshots, snapshotProject } from '../snapshots';
import { capability, type Downloads } from '../runtime';

/** Save and open jobs as plain text files. The Mac app will swap this for native Save/Open. */
export function ProjectDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project);
  const loadProject = useStore((s) => s.loadProject);
  const json = JSON.stringify(project, null, 2);
  const [text, setText] = useState(json);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const sent = useShop((s) => s.sent);
  useEffect(() => { void startShop(); }, []);
  // The design last replaced by opening another one, if any
  const backup = (() => { try { const b = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? 'null') as { at: number; project: Project } | null; return b?.project ? b : null; } catch { return null; } })();

  const snaps = listSnapshots();
  const load = (raw: string, fromInbox = false) => {
    try {
      loadProject(JSON.parse(raw) as Project);
      if (fromInbox) void clearSent();
      onClose();
    } catch (e) {
      setMsg({ kind: 'err', text: e instanceof SyntaxError ? 'That isn’t a Cabinet Studio project file (or only part of one). Pick the .json design file, or paste the whole text.' : (e as Error).message });
    }
  };

  // Profiles only: each replaces the drawing of the same number in the open design, the rest stay
  const profileNames = (raw: string) => { try { return Object.values(JSON.parse(raw) as Record<string, { name?: string }>).map((x) => x.name ?? 'profile').join(', '); } catch { return 'unreadable'; } };
  const applyProfiles = (raw: string) => {
    try {
      const add = JSON.parse(raw) as NonNullable<Project['profiles']>;
      useStore.getState().commit((p) => ({ ...p, profiles: { ...(p.profiles ?? {}), ...add } }));
      void clearSent();
      setMsg({ kind: 'ok', text: `Updated ${Object.keys(add).length} profile drawing${Object.keys(add).length === 1 ? '' : 's'} in ${project.name}.` });
    } catch { setMsg({ kind: 'err', text: 'Those profiles couldn’t be read.' }); }
  };

  const copy = () => {
    setText(json);
    navigator.clipboard.writeText(json).then(
      () => setMsg({ kind: 'ok', text: 'Copied. Paste it into a text file to keep a copy of this job.' }),
      () => { area.current?.select(); setMsg({ kind: 'ok', text: 'Text selected. Press ⌘C to copy it.' }); },
    );
  };

  const download = async () => {
    setDownloading(true);
    setMsg(null);
    try {
      const stem = project.name.replace(/[\\/:*?"<>|]/g, '').trim() || 'Cabinet Studio project';
      const filename = `${stem}.json`;
      const data = new Blob([json], { type: 'application/json' });
      const downloads = await capability<Downloads>('downloads');
      if (downloads) {
        await downloads.save({ filename, data });
      } else {
        const url = URL.createObjectURL(data);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      setMsg({ kind: 'ok', text: 'Check Downloads or Files for the project copy before closing.' });
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code !== 'declined' && code !== 'cancelled') {
        setMsg({ kind: 'err', text: 'The download failed. Try again or use Copy project.' });
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="pf-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="pf-title">Project file</h2>
        <p>Download a project copy before closing to keep an independent backup. You can reopen it here from Files.</p>
        {sent?.kind === 'profiles' && (
          <p className="ok">
            Moulding profiles sent by Claude for <b>{sent.name}</b>: {profileNames(sent.text)}.{' '}
            {sent.name.toLowerCase() !== project.name.toLowerCase() && <span className="warn-text">The design open now is “{project.name}”. Open {sent.name} first. </span>}
            <button className="primary" disabled={sent.name.toLowerCase() !== project.name.toLowerCase()} onClick={() => applyProfiles(sent.text)}>Apply to this design</button>
          </p>
        )}
        {sent && sent.kind !== 'profiles' && (
          <p className="ok">
            Design sent by Claude: <b>{sent.name}</b>{sent.at ? `, ${new Date(sent.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}.{' '}
            <button className="primary" onClick={() => load(sent.text, true)}>Open it</button>
          </p>
        )}
        <textarea id="pf-text" ref={area} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        {backup && (
          <p className="hint">
            Last design replaced in this browser: <b>{backup.project.name}</b>, {new Date(backup.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.{' '}
            <button className="mini" onClick={() => setText(JSON.stringify(backup.project, null, 2))}>Show it</button> then Open pasted project to bring it back.
          </p>
        )}
        {snaps.length > 0 && (
          <details className="snapshots">
            <summary className="hint">Recovery copies on this device ({snaps.length})</summary>
            <p className="hint">Kept every ten minutes while you work, and before a design is replaced. Opening one keeps a copy of the design open now first.</p>
            <ul>{snaps.map((x) => <li key={x.at}><b>{x.name}</b>, {new Date(x.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} <span className="muted">({x.reason.toLowerCase()})</span> <button className="mini" onClick={() => load(JSON.stringify(snapshotProject(x)))}>Open</button></li>)}</ul>
          </details>
        )}
        {msg && <p className={msg.kind === 'err' ? 'warn' : 'ok'}>{msg.text}</p>}
        <div className="modal-actions">
          {/* No accept filter: iPad and the Claude app grey out .json files when one is set, and load() rejects anything that isn’t a project */}
          <FileButton onFiles={(f) => { const file = f?.[0]; if (file) file.text().then(load); }}>Open file…</FileButton>
          <span className="spacer" />
          <button disabled={downloading} onClick={() => void download()}>Download project copy</button>
          <button onClick={copy}>Copy project</button>
          <button className="primary" disabled={text === json} onClick={() => load(text)}>Open pasted project</button>
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
