import { useEffect, useRef, useState } from 'react';
import { graphics, has3d } from '../graphics';
import * as THREE from 'three';
import { create } from 'zustand';
import { live, useNav } from '../three/navigation';
import { photoRender, type Mood } from '../three/photoRender';
import { cleanRender } from '../three/cleanRender';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { keepRendered } from '../model/renderKeep';
import { designKeyFor, designRenderPrompt, finishRenderPrompt, geminiModels, outOfDate, renderOf, type RenderImage, type Shot } from '../model/rendering';
import { uid } from '../model/defaults';
import { base64ToBlob, blobToDataUrl, shrinkImage, type Assets, type Mcp, urlBlob } from '../runtime';
import { renderSize, shotKinds, type RenderPreset } from '../model/renderLook';
import { composeView } from '../three/navigation';
import type { PhotoLooks } from '../three/photoMaterials';
import { activeAltId, altTabs, switchAlt } from '../model/alternatives';
import { GEMINI, geminiError, storeImage, useCapability, useRender, useView } from './Rendering';
import { Field } from './fields';

const toPart = async (b: Blob) => ({ data: (await blobToDataUrl(await shrinkImage(b, 1536, 0.88))).split(',')[1], mimeType: 'image/jpeg' });

/** Asked from elsewhere (the Rendering tab): open the photo render on these pictures. */
export const usePhotoAsk = create<{ open: boolean; which: Which; ask: (w: Which) => void; close: () => void }>((set) => ({
  open: false, which: 'this', ask: (which) => set({ open: true, which }), close: () => set({ open: false }),
}));
type Which = 'this' | 'all' | 'stale' | 'alts';

/** Where the live camera is, as a view to keep. */
function poseOf(cam: THREE.Camera, el: HTMLCanvasElement | null): Omit<Shot, 'id' | 'name'> {
  const p = cam as THREE.PerspectiveCamera;
  return { pos: p.position.toArray() as Shot['pos'], quat: p.quaternion.toArray() as Shot['quat'], fov: p.fov ?? 50, aspect: el ? el.clientWidth / Math.max(1, el.clientHeight) : p.aspect ?? 1.5 };
}
/** A camera standing where a kept view stood. */
function cameraOf(pose: Omit<Shot, 'id' | 'name'>, like: THREE.Camera | null | undefined): THREE.PerspectiveCamera {
  const l = like as THREE.PerspectiveCamera | undefined;
  const c = new THREE.PerspectiveCamera(pose.fov, pose.aspect, l?.near ?? 1, l?.far ?? 10000);
  c.position.fromArray(pose.pos); c.quaternion.fromArray(pose.quat); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
}

/** The 3D view's picture buttons: the photo render, and keeping this view for the proposal pictures. */
export function DesignRenderButton() {
  const [shot, setShot] = useState<{ blob: Blob; url: string; photo?: boolean } | null>(null);
  const ask = usePhotoAsk();
  const [msg, setMsg] = useState('');
  const close = () => { if (shot) URL.revokeObjectURL(shot.url); setShot(null); };
  return (
    <>
      <button className="render-view-btn" onClick={() => ask.ask('this')} title="A clean picture of the design exactly as drawn, from this view, with soft shadows and real materials">Photo render</button>
      <SaveViewButton onMsg={setMsg} />
      {msg && <span className="render-view-msg">{msg}</span>}
      {/* On the page body: inside the view's corner the add-toolbar would sit on top of it */}
      {shot && createPortal(<DesignRenderDialog shot={shot} onClose={close} />, document.body)}
      {ask.open && createPortal(<PhotoRenderDialog which={ask.which} onClose={ask.close} onGemini={(blob) => { ask.close(); setShot({ blob, url: URL.createObjectURL(blob), photo: true }); }} />, document.body)}
    </>
  );
}

/** Keep this view on the shot list: the proposal pictures are rendered from every view kept. */
function SaveViewButton({ onMsg }: { onMsg: (m: string) => void }) {
  const { r, set } = useRender();
  const save = () => {
    const cam = live.camera;
    if (!cam) { onMsg('Open the 3D view first.'); return; }
    const n = (r.shots?.length ?? 0) + 1;
    set((cur) => ({ shots: [...(cur.shots ?? []), { id: uid('shot'), name: `View ${n}`, ...poseOf(cam, document.querySelector<HTMLCanvasElement>('.stage canvas')) }] }));
    onMsg(`Kept as View ${n}. Photo render can do every kept view at once; name them on the Rendering tab.`);
  };
  return <button className="render-view-btn" onClick={save} title="Keep this view for the proposal pictures: Photo render can then render every kept view in one go">Save this view</button>;
}

export function DesignRenderDialog({ shot, onClose }: { shot: { blob: Blob; url: string; photo?: boolean }; onClose: () => void }) {
  const { project, r, set } = useRender();
  const setMode = useStore((s) => s.setMode);
  const select = useView((s) => s.select);
  const mcp = useCapability<Mcp>('mcp');
  const assets = useCapability<Assets>('assets');
  const photos = r.images.filter((i) => i.kind === 'photo');
  const [notes, setNotes] = useState('');
  const [photoId, setPhotoId] = useState<string>(photos[0]?.id ?? '');
  const [state, setState] = useState<{ busy?: boolean; error?: string; result?: { id: string; url: string } }>({});
  const photo = photos.find((p) => p.id === photoId);
  const [staging, setStaging] = useState(false);
  const prompt = shot.photo ? finishRenderPrompt(project, notes, staging, !!photo) : designRenderPrompt(project, notes, !!photo);

  const go = async () => {
    if (!mcp) return;
    setState({ busy: true });
    try {
      const images = [await toPart(shot.blob)];
      if (photo) images.push(await toPart(await urlBlob(photo.url)));
      const res = await mcp.callTool(GEMINI, 'render_image', { prompt, images, model: r.geminiModel || geminiModels[0].id }, { cache: false });
      const img = res.content.find((c) => c.type === 'image' && c.data);
      if (!img) throw { code: 'tool_error', message: res.content.find((c) => c.text)?.text || 'No image came back.' };
      const stored = { ...(await storeImage(base64ToBlob(img.data!, img.mimeType || 'image/png'), 'rendering', assets, 'Design rendering')), source: 'ai' as const };
      const view = await storeImage(shot.blob, 'photo', assets, 'Design view');
      // Keep the model view as the "before" next to it, unless there's a real room photo
      set((cur) => ({ images: [...cur.images, ...(photos.length ? [] : [{ ...view, note: 'Design view' }]), { ...stored, note: notes.trim().slice(0, 60) }], quoteId: renderOf(project).quoteId ?? stored.id }));
      select(stored.id);
      setState({ result: { id: stored.id, url: stored.url } });
    } catch (e) {
      setState({ error: geminiError(e as { code?: string; message?: string; result?: unknown }) });
    }
  };

  return (
    <div className="modal-back" onClick={state.busy ? undefined : onClose}>
      <div className="modal wide design-render" role="dialog" aria-modal="true" aria-labelledby="dr-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="dr-title">{shot.photo ? 'Finish the photo with Gemini' : 'Render this view with Gemini'}</h2>
        <div className="dr-pair">
          <figure><img src={shot.url} alt="The design view" /><figcaption>{shot.photo ? 'Photo render (exact)' : 'Your design view'}</figcaption></figure>
          <figure>
            {state.result ? <img src={state.result.url} alt="Rendering" /> : <div className="dr-wait">{state.busy ? 'Gemini is rendering… usually 15 to 60 seconds' : 'The rendering appears here'}</div>}
            <figcaption>Rendering</figcaption>
          </figure>
        </div>
        {!state.result && (
          <>
            <div className="grid2">
              <Field label="Room photo for context" htmlFor="dr-photo">
                <select id="dr-photo" value={photoId} onChange={(e) => setPhotoId(e.target.value)}>
                  <option value="">None: use the design’s colors</option>
                  {photos.map((p) => <option key={p.id} value={p.id}>{p.note || p.name}</option>)}
                </select>
              </Field>
              <Field label="Gemini model" htmlFor="dr-model">
                <select id="dr-model" value={r.geminiModel || geminiModels[0].id} onChange={(e) => set({ geminiModel: e.target.value })}>
                  {geminiModels.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </Field>
            </div>
            {shot.photo && <label className="chk-row"><input type="checkbox" checked={staging} onChange={(e) => setStaging(e.target.checked)} /> Add a few books, baskets and a rug (nothing in front of doors or drawers)</label>}
            <Field label="Anything to add (optional)" htmlFor="dr-notes">
              <textarea id="dr-notes" rows={2} value={notes} placeholder="Unlacquered brass knobs, warm evening light, books and baskets on the shelves…" onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <details className="dr-prompt"><summary>Prompt sent to Gemini</summary><pre>{prompt}</pre></details>
          </>
        )}
        {state.error && <p className="warn" role="status">{state.error}</p>}
        {!mcp && <p className="warn">Rendering needs the app open on claude.ai with the “{GEMINI}” connector added.</p>}
        <div className="modal-actions">
          {state.result ? (
            <>
              <button onClick={() => setState({})}>Render again</button>
              <button onClick={() => { onClose(); setMode('render'); }}>Open in Rendering tab</button>
              <button className="primary" onClick={onClose}>Done</button>
            </>
          ) : (
            <>
              <button onClick={onClose} disabled={state.busy}>Cancel</button>
              <button className="primary" onClick={go} disabled={!mcp || state.busy}>{state.busy ? 'Rendering…' : 'Render with Gemini'}</button>
            </>
          )}
        </div>
        {state.result && <p className="hint">Saved under Renderings{renderOf(project).quoteId === state.result.id ? ' and picked to go with the quote' : ''}.</p>}
      </div>
    </div>
  );
}

const qualities = [
  { id: 'quick', label: 'Quick preview: clean, in a few seconds', samples: 48, long: 1600, traced: false, preset: 'preview' as RenderPreset },
  { id: 'best', label: 'Best clean: bigger and smoother', samples: 160, long: 2400, traced: false, preset: 'preview' as RenderPreset },
  { id: 'traced', label: 'Presentation: path traced, real bounced light (slow; needs a strong graphics card)', samples: 420, long: 3000, traced: true, preset: 'presentation' as RenderPreset },
  { id: 'print', label: 'Print: path traced, large (several minutes; plenty of memory)', samples: 900, long: 5000, traced: true, preset: 'print' as RenderPreset },
] as const;

/** The finishes as a photograph shows them: paint sheen, stain topcoat, the hardware's metal. */
const looksOf = (p: ReturnType<typeof useStore.getState>['project']): PhotoLooks => ({ paintSheen: p.finishes.paintSheen, stainGrade: p.settings.finish === 'stain', topcoat: p.finishes.topcoat, hardware: p.settings.pullFinish });

/** One picture to make: from a kept view (or the one on screen), in a light, replacing an older one or not. */
interface Job { label: string; pose: Omit<Shot, 'id' | 'name'>; shotId?: string; mood: Mood; replace?: RenderImage; note: string; /** Render with this design alternative on screen (then put back). */ altId?: string; altName?: string; /** An elevation's flat camera, used as it is (it can't be kept as a view). */ direct?: THREE.Camera }

/**
 * A picture of the design exactly as drawn, from the view on screen, every kept view, or again for each
 * picture the design has changed under. Clean (many passes averaged) by default; path traced on request.
 */
function PhotoRenderDialog({ which: which0, onClose, onGemini }: { which: Which; onClose: () => void; onGemini: (b: Blob) => void }) {
  const { project, r, set } = useRender();
  const assets = useCapability<Assets>('assets');
  const select = useView((s) => s.select);
  const [mood, setMood] = useState<Mood>('day');
  const [q, setQ] = useState<(typeof qualities)[number]['id']>('quick');
  const shots = r.shots ?? [];
  const stale = outOfDate(project).filter((i) => i.pose);
  const [which, setWhich] = useState<Which>(which0 === 'all' && !shots.length ? 'this' : which0 === 'stale' && !stale.length ? 'this' : which0);
  const [state, setState] = useState<{ busy?: boolean; step?: string; done?: number; of?: number; error?: string; result?: { blob: Blob; url: string; pose: Job['pose']; flat?: boolean; design: string; job: string }; saved?: boolean; batch?: number; skipped?: number; discarded?: number; cancelled?: boolean }>({});
  const box = useRef<HTMLDivElement>(null);
  // Stopping (6.6a). `cancel`: the renderer stops the picture in progress, which is thrown away (never kept in place of a good one).
  // `after`: the queue ends once the picture in progress is finished (it's kept, whole). `keep`: a single picture stopped by
  // "Stop here and keep it" is shown as it is. `run` numbers each Render press: a result from a run that's been cancelled,
  // replaced or closed is ignored when it arrives late.
  // (Always changed in place: the renderer holds this very object, so a new one would go unseen.)
  const stop = useRef({ cancel: false, after: false, keep: false });
  const run = useRef(0);
  useEffect(() => () => { stop.current.cancel = true; run.current++; }, []);

  const jobsFor = (): Job[] | string => {
    const view = document.querySelector<HTMLCanvasElement>('.stage canvas');
    if (which === 'this') {
      if (!live.camera || !view) return 'Open the 3D view first, turned the way you want the picture.';
      const flat = !(live.camera as THREE.PerspectiveCamera).isPerspectiveCamera;
      return [{ label: 'This view', pose: poseOf(live.camera, view), mood, note: '', ...(flat ? { direct: live.camera } : {}) }];
    }
    if (which === 'all') return shots.map((s) => ({ label: s.name, pose: s, shotId: s.id, mood, note: s.name, replace: r.images.find((i) => i.shotId === s.id && i.mood === mood && !i.altId) }));
    if (which === 'alts') {
      // The same kept views (or the view on screen) for every design alternative: identical cameras to compare
      const poses = shots.length ? shots.map((s) => ({ label: s.name, pose: s as Job['pose'], shotId: s.id })) : live.camera && view && (live.camera as THREE.PerspectiveCamera).isPerspectiveCamera ? [{ label: 'This view', pose: poseOf(live.camera, view), shotId: undefined }] : [];
      if (!poses.length) return 'Turn the 3D view the way you want it (or save views) first.';
      return altTabs(project).flatMap((t) => poses.map((x) => ({ ...x, mood, note: `${t.name}: ${x.label}`, altId: t.id, altName: t.name, replace: r.images.find((i) => i.altId === t.id && i.mood === mood && (x.shotId ? i.shotId === x.shotId : false)) })));
    }
    return stale.map((i) => ({ label: i.note || 'Picture', pose: i.pose!, shotId: i.shotId, mood: i.mood ?? 'day', note: i.note, replace: i, ...(i.altId && altTabs(project).some((t) => t.id === i.altId) ? { altId: i.altId, altName: i.altName } : {}) }));
  };

  const renderOne = async (job: Job, Q: (typeof qualities)[number], k: number, n: number): Promise<{ blob: Blob; design: string; changed: boolean }> => {
    const scene = live.scene;
    if (!scene) throw new Error('the 3D view isn’t open');
    const a = job.pose.aspect;
    // Sized to the device's memory (a phone or small laptop gets a smaller picture, not a crash)
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const { width, height } = renderSize(Q.preset, a, mem);
    void Q.long;
    if (!has3d()) throw new Error(`Renderings need 3D graphics, and ${graphics().forced ? 'this copy runs without them (review or test setting)' : 'this browser can’t provide them'}. The drawings and the presentation work without them.`);
    // A comparison: put that alternative on screen for the picture
    const altWas = activeAltId(useStore.getState().project);
    if (job.altId && job.altId !== altWas) { useStore.getState().commit((p) => switchAlt(p, job.altId!)); await new Promise((ok) => setTimeout(ok, 700)); }
    // The design as it is when this picture starts: what the picture shows, and what it's stamped with
    const design = designKeyFor(useStore.getState().project, job.altId);
    // Evening: the cabinet lighting on
    const nav = useNav.getState(), lightsWere = nav.lights;
    if (job.mood === 'evening' && !lightsWere) { nav.setLights(true); await new Promise((ok) => setTimeout(ok, 400)); }
    try {
      const blob = await (Q.traced ? photoRender : cleanRender)(live.scene ?? scene, job.direct ?? cameraOf(job.pose, live.camera), { width, height, samples: Q.samples, mood: job.mood, looks: looksOf(useStore.getState().project), stop: stop.current, onProgress: (done, of, canvas) => {
        if (box.current && canvas.parentElement !== box.current) { box.current.innerHTML = ''; canvas.style.width = '100%'; canvas.style.height = 'auto'; box.current.appendChild(canvas); }
        setState((st) => ({ ...st, done, of, step: n > 1 ? `${job.label} (${k + 1} of ${n})` : undefined }));
      } });
      // A design changed while it rendered (another window, an undo): the picture may show some of each, so it isn't kept
      return { blob, design, changed: designKeyFor(useStore.getState().project, job.altId) !== design };
    } finally {
      if (job.mood === 'evening' && !lightsWere) useNav.getState().setLights(false);
      if (job.altId && activeAltId(useStore.getState().project) !== altWas) useStore.getState().commit((p) => switchAlt(p, altWas));
    }
  };

  /** Keep a picture with the job: in place of the one it replaces (keeping its note and its place with the quote), or added. */
  /**
   * Keep a finished picture (6.6a closeout): stored first, then checked again just before it goes on the job
   * (the run still on and not cancelled, the same job, its alternative still there, the design as it was when
   * the picture started); the picture it replaces keeps its file until the new one is on the job; a stored
   * file that isn't used is removed. `me` is the run it belongs to (none: saved by hand from a single picture).
   */
  const keep = async (blob: Blob, job: Job, design: string, ctx: { me?: number; job: string }): Promise<RenderImage | string> => {
    const old = job.replace;
    let placed: RenderImage | null = null;
    const r = await keepRendered({
      store: () => storeImage(blob, 'rendering', assets, 'Photo render'),
      old,
      removeAsset: assets ? (id) => assets.delete(id) : undefined,
      check: () => {
        const p = useStore.getState().project;
        if (ctx.me !== undefined && (run.current !== ctx.me || stop.current.cancel)) return 'cancelled';
        if ((p.projectId ?? '') !== ctx.job) return 'another job is open';
        if (job.altId && !altTabs(p).some((t) => t.id === job.altId)) return 'its design alternative was removed';
        if (designKeyFor(p, job.altId) !== design) return 'the design changed while it was saved';
        return null;
      },
      commit: (img) => {
        const made: RenderImage = { ...img, source: 'model', note: job.note || `Photo render, ${job.mood}`, design, ...(job.direct ? {} : { pose: job.pose }), shotId: job.shotId, mood: job.mood, ...(job.altId ? { altId: job.altId, altName: job.altName } : {}) };
        // In place of the picture it replaces, if that's still on the job; else added
        const stillThere = old && renderOf(useStore.getState().project).images.some((i) => i.id === old.id);
        if (old && stillThere) { placed = { ...made, id: old.id, note: old.note || made.note }; set((cur) => ({ images: cur.images.map((i) => (i.id === old.id ? placed! : i)) })); }
        else { placed = made; set((cur) => ({ images: [...cur.images, made] })); }
      },
    });
    return 'kept' in r && placed ? placed : 'discarded' in r ? r.discarded : 'not kept';
  };

  const go = async () => {
    const jobs = jobsFor();
    if (typeof jobs === 'string') { setState({ error: jobs }); return; }
    if (!jobs.length) { setState({ error: which === 'all' ? 'No views kept yet. Turn the 3D view the way you want it and press Save this view.' : 'Nothing is out of date.' }); return; }
    const Q = qualities.find((x) => x.id === q)!;
    stop.current = { cancel: false, after: false, keep: false };
    const me = ++run.current;
    const jobAt = useStore.getState().project.projectId ?? '';
    const live_ = () => run.current === me;
    setState({ busy: true, done: 0, of: Q.samples });
    useStore.getState().select(null);
    try {
      if (jobs.length === 1 && which === 'this') {
        const r = await renderOne(jobs[0], Q, 0, 1);
        if (!live_()) return;
        if ((stop.current.cancel && !stop.current.keep) || r.changed) { setState(r.changed ? { error: 'The design changed while it rendered, so the picture wasn’t kept. Render it again.' } : { cancelled: true }); return; }
        setState({ result: { blob: r.blob, url: URL.createObjectURL(r.blob), pose: jobs[0].pose, flat: !!jobs[0].direct, design: r.design, job: jobAt } });
        return;
      }
      let made = 0, discarded = 0, last: RenderImage | null = null;
      for (const [k, job] of jobs.entries()) {
        if (stop.current.cancel || stop.current.after || !live_()) break;
        const r = await renderOne(job, Q, k, jobs.length);
        if (!live_()) return;
        // Cancelled during this picture, or its design changed meanwhile: not kept (the view's earlier picture, if any, stays)
        if (stop.current.cancel || r.changed) { discarded++; if (stop.current.cancel) break; continue; }
        const kept = await keep(r.blob, job, r.design, { me, job: jobAt });
        if (typeof kept === 'string') { discarded++; if (stop.current.cancel || !live_()) break; continue; }
        last = kept;
        made++;
      }
      if (!live_()) return;
      if (last) select(last.id);
      setState({ batch: made, skipped: jobs.length - made - discarded, discarded });
    } catch (e) {
      if (live_()) setState({ error: `The photo render didn’t work on this device: ${(e as Error).message}. Try Quick, or a computer with a stronger graphics card.` });
    }
  };
  const save = async () => {
    if (!state.result) return;
    const img = await keep(state.result.blob, { label: '', pose: state.result.pose, mood, note: '', ...(state.result.flat ? { direct: live.camera ?? undefined } : {}) }, state.result.design, { job: state.result.job });
    if (typeof img === 'string') { setState((st) => ({ ...st, error: `Not saved: ${img}. Render it again.` })); return; }
    select(img.id);
    setState((st) => ({ ...st, saved: true }));
  };
  const counts = { all: shots.length, stale: stale.length };
  return (
    <div className="modal-back" onClick={state.busy ? undefined : onClose}>
      <div className="modal wide design-render" role="dialog" aria-modal="true" aria-labelledby="pr-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="pr-title">Photo render</h2>
        <p className="hint">A picture of the design exactly as drawn: soft shadows, the paint, wood, stone and metal as picked. Nothing is made up, so it can go to the client as is.</p>
        {state.result
          ? <img src={state.result.url} alt="Photo render" style={{ width: '100%', borderRadius: 6 }} />
          : state.batch != null
            ? <p className="ok" role="status">{state.batch} picture{state.batch === 1 ? '' : 's'} saved on the Rendering tab{which === 'stale' ? ', each in place of the out-of-date one' : ''}.{state.discarded ? ` ${state.discarded} not kept (cancelled, or the design changed while it rendered); any earlier picture of that view is unchanged.` : ''}{state.skipped ? ` ${state.skipped} not rendered.` : ''}</p>
            : state.cancelled
              ? <p className="hint" role="status">Cancelled: nothing was kept, and the earlier pictures are unchanged.</p>
            : <div ref={box} className="dr-wait" style={{ minHeight: 220 }}>{state.busy ? 'Setting up the scene…' : 'The picture appears here as it renders.'}</div>}
        {!state.result && !state.busy && state.batch == null && (
          <div className="grid2">
            <Field label="Pictures" htmlFor="pr-which">
              <select id="pr-which" value={which} onChange={(e) => setWhich(e.target.value as Which)}>
                <option value="this">This view</option>
                <option value="all" disabled={!counts.all}>Every kept view ({counts.all})</option>
                <option value="stale" disabled={!counts.stale}>Out of date since the design changed ({counts.stale})</option>
                <option value="alts" disabled={altTabs(project).length < 2}>Every alternative, same views ({altTabs(project).length} designs)</option>
              </select>
            </Field>
            {which !== 'stale' && (
              <Field label="Light" htmlFor="pr-mood">
                <select id="pr-mood" value={mood} onChange={(e) => setMood(e.target.value as Mood)}>
                  <option value="day">Day: soft daylight and the cans</option>
                  <option value="evening">Evening: the cans and cabinet lighting</option>
                  <option value="golden">Golden hour: low warm sun and the lights</option>
                </select>
              </Field>
            )}
            {which === 'this' && (
              <div className="field">
                <span className="label">Compose the view</span>
                <div className="order-actions">{shotKinds.map((k) => <button key={k.v} className="mini" title={k.hint} onClick={() => { const r = composeView(k.v); setState(!r.ok ? { error: 'Open the 3D view first.' } : r.fits === false ? { error: 'The room is too shallow to fit all of it, even with the widest lens: part is cut off. Try the corner view, or turn the view by hand.' } : {}); }}>{k.label}</button>)}</div>
              </div>
            )}
            <Field label="Quality" htmlFor="pr-q">
              <select id="pr-q" value={q} onChange={(e) => setQ(e.target.value as typeof q)}>
                {qualities.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </Field>
          </div>
        )}
        {!state.busy && state.batch == null && !state.result && which === 'stale' && <p className="hint">Each is rendered again from its own view and light, and takes the old one’s place, so the one picked for the quote stays picked.</p>}
        {state.busy && <p className="hint" role="status">Rendering{state.step ? ` ${state.step}` : ''}: {state.done ?? 0} of {state.of} passes. Keep this tab in front; it goes faster.</p>}
        {state.error && <p className="warn" role="status">{state.error}</p>}
        <div className="modal-actions">
          {state.result ? (
            <>
              <button onClick={() => setState({})}>Render again</button>
              <button onClick={() => onGemini(state.result!.blob)} title="Gemini adds photographic polish (and decor, if you like), keeping the cabinetry as drawn">Finish with Gemini…</button>
              <button className="primary" disabled={state.saved} onClick={save}>{state.saved ? 'Saved for the proposal' : 'Save for the proposal'}</button>
              <button onClick={onClose}>Done</button>
            </>
          ) : state.batch != null ? (
            <button className="primary" onClick={onClose}>Done</button>
          ) : state.busy ? (
            <>
              {which === 'this'
                ? <button onClick={() => { Object.assign(stop.current, { cancel: true, after: true, keep: true }); }} title="Stop now and show the picture so far, to save or not">Stop here and keep it</button>
                : <button onClick={() => { stop.current.after = true; setState((st) => ({ ...st, step: `${st.step ?? ''}, then stopping` })); }} title="Finish the picture in progress and keep it; the rest aren't rendered">Stop after this one</button>}
              <button onClick={() => { Object.assign(stop.current, { cancel: true, after: true, keep: false }); setState((st) => ({ ...st, step: 'cancelling' })); }} title="Stop now: the picture in progress isn't kept">Cancel now</button>
            </>
          ) : (
            <>
              <button onClick={onClose}>Cancel</button>
              <button className="primary" onClick={go}>Render</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
