// A control's role and name, as the CS-654 inventory and parity checks compare them.
import type { Page } from 'playwright';

/** Every visible control's name in `scope`, digits folded so counts don't matter. */
export function names(page: Page, scope = 'body'): Promise<string[]> {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope) ?? document.body;
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const name = (e: Element) => {
      const h = e as HTMLInputElement;
      const lab = h.labels?.[0]?.textContent || (e.closest('label')?.textContent) || '';
      const n = e.getAttribute('aria-label') || (e.tagName === 'BUTTON' || e.getAttribute('role') === 'tab' || e.tagName === 'A' ? e.textContent : '') || lab || h.placeholder || e.getAttribute('title') || h.id || '';
      return n.replace(/\s+/g, ' ').replace(/\d+([.,/]\d+)*/g, '#').trim().slice(0, 60);
    };
    const kind = (e: Element) => (e.getAttribute('role') === 'tab' ? 'tab' : e.tagName === 'INPUT' ? `input:${(e as HTMLInputElement).type}` : e.tagName.toLowerCase());
    return [...root.querySelectorAll('button, input, select, textarea, [role=tab], a[href]')].filter(vis).map((e) => `${kind(e)}:${name(e)}`).filter((s) => !s.endsWith(':'));
  }, scope);
}

/** Every name each visible control in `scope` could be listed under (label, text, placeholder, title or id), so a
 *  control recorded by its id when its label pointed elsewhere still matches the same control labelled. */
export function aliases(page: Page, scope = 'body'): Promise<string[]> {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope) ?? document.body;
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const fold = (n: string | null | undefined) => (n ?? '').replace(/\s+/g, ' ').replace(/\d+([.,/]\d+)*/g, '#').trim().slice(0, 60);
    const kind = (e: Element) => (e.getAttribute('role') === 'tab' ? 'tab' : e.tagName === 'INPUT' ? `input:${(e as HTMLInputElement).type}` : e.tagName.toLowerCase());
    const out: string[] = [];
    for (const e of root.querySelectorAll('button, input, select, textarea, [role=tab], a[href]')) {
      if (!vis(e)) continue;
      const h = e as HTMLInputElement;
      for (const n of [e.getAttribute('aria-label'), e.textContent, h.labels?.[0]?.textContent, e.closest('label')?.textContent, h.placeholder, e.getAttribute('title'), h.id]) {
        const f = fold(n); if (f) out.push(`${kind(e)}:${f}`);
      }
    }
    return out;
  }, scope);
}
