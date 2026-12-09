// Browser tests reach a screen the way a person does in the CS-654 shell: the workspace on the rail, then
// its stage tab. `mode` is the app's own name for the screen (design, quote, biz…).
import type { Page } from 'playwright';

export const allModes = ['dash', 'clients', 'design', 'quote', 'drawings', 'render', 'furniture', 'parts', 'cutlist', 'faceframe', 'job', 'money', 'biz', 'settings'] as const;

export async function goTo(page: Page, mode: string, settle = 600): Promise<void> {
  const tab = page.locator(`[role=tab][data-mode="${mode}"]`);
  if (!(await tab.count()) || !(await tab.first().isVisible())) await page.locator(`.rail [data-modes~="${mode}"]`).click();
  if ((await tab.count()) && (await tab.first().isVisible())) await tab.first().click();
  await page.waitForTimeout(settle);
}

/** An item of the header's File menu (Project file, Save to Dropbox, New job, Present). */
export async function fileMenu(page: Page, item: RegExp | string): Promise<void> {
  await page.locator('.file-menu .menu-btn').click();
  await page.getByRole('menuitem', { name: item }).click();
}
