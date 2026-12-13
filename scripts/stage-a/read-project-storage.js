/*
 * Run this expression in the private Stage A application's frame in Safari Web Inspector.
 * Use a fictional cabinet rename. Set marker below to that exact name before running.
 * This reads browser-local stores only, returns no project contents and makes no network calls.
 */
(async (marker = 'W1 RC3 persistence fixture') => {
  const result = {
    embedded: window.self !== window.top,
    local: 'unavailable',
    register: 'unavailable',
    mirrorAgrees: null,
    persistentStorage: null,
  };
  const containsMarker = (raw) => {
    try {
      const project = JSON.parse(raw);
      return Array.isArray(project?.cabinets) && project.cabinets.some((cabinet) => cabinet.name === marker);
    } catch {
      return false;
    }
  };
  let local;
  try {
    local = localStorage.getItem('cabinet-studio.project.v1');
    result.local = local == null ? 'missing' : containsMarker(local) ? 'matches fixture' : 'other revision';
  } catch { /* storage unavailable */ }
  try {
    result.persistentStorage = await navigator.storage?.persisted() ?? null;
  } catch { /* a policy check can be denied */ }
  if (typeof indexedDB === 'undefined') return result;
  if (typeof indexedDB.databases === 'function') {
    try {
      if (!(await indexedDB.databases()).some(({ name }) => name === 'cabinet-studio.save-register')) {
        result.register = 'missing';
        return result;
      }
    } catch { return result; }
  }
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(result), 3000);
    const finish = () => { clearTimeout(timeout); resolve(result); };
    let open;
    try { open = indexedDB.open('cabinet-studio.save-register'); }
    catch { finish(); return; }
    open.onupgradeneeded = () => {
      // Avoid creating an empty register for a browser that lost the database.
      open.transaction.abort();
      result.register = 'missing';
    };
    open.onerror = finish;
    open.onblocked = finish;
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('head')) {
        db.close();
        result.register = 'missing';
        finish();
        return;
      }
      const read = db.transaction('head', 'readonly').objectStore('head').get('project');
      read.onsuccess = () => {
        const content = read.result?.content;
        result.register = typeof content !== 'string' ? 'missing' : containsMarker(content) ? 'matches fixture' : 'other revision';
        if (typeof content === 'string' && typeof local === 'string') result.mirrorAgrees = content === local;
        db.close();
        finish();
      };
      read.onerror = () => { db.close(); finish(); };
    };
  });
})()
