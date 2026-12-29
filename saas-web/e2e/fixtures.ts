import { expect, test as base, type Page } from '@playwright/test';

/** Mọi test đều đỏ nếu trang ném lỗi JavaScript. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

export async function openHome(page: Page) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('html')).not.toHaveAttribute('data-loading');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

export const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
