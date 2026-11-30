// Keeping a finished photo render (6.6a closeout): the picture is stored (an upload can take a while),
// then checked again immediately before it's put on the job, because while it was stored the render may
// have been cancelled, the dialog closed, another job opened, the alternative removed, or the design
// changed. Only a picture still wanted goes on the job; the picture it replaces keeps its stored file
// until the new one is safely on the job; a stored file that isn't used is removed.

export interface Stored { id: string; assetId?: string }

export async function keepRendered<T extends Stored>(o: {
  /** Store the picture (upload it, or make its data URL). */
  store: () => Promise<T>;
  /** Asked immediately before committing: null if the picture is still wanted, else why not. */
  check: () => string | null;
  /** Put it on the job (in place of `old`, or added). */
  commit: (img: T) => void;
  /** Remove a stored file (an asset id); failures are ignored, nothing else depends on it. */
  removeAsset?: (assetId: string) => Promise<unknown>;
  /** The picture it replaces, if any. */
  old?: { assetId?: string };
}): Promise<{ kept: T } | { discarded: string }> {
  const drop = async (assetId?: string) => { if (assetId && o.removeAsset) await o.removeAsset(assetId).catch(() => undefined); };
  let img: T;
  try { img = await o.store(); } catch (e) { return { discarded: `it couldn’t be stored (${(e as Error).message})` }; }
  const why = o.check();
  if (why) { await drop(img.assetId); return { discarded: why }; }
  try { o.commit(img); } catch (e) { await drop(img.assetId); return { discarded: `it couldn’t be saved with the job (${(e as Error).message})` }; }
  // Only now is the earlier picture's file let go
  if (o.old?.assetId && o.old.assetId !== img.assetId) await drop(o.old.assetId);
  return { kept: img };
}
