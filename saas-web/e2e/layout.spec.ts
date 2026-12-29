import { expect, noOverflow, openHome, test } from './fixtures';

for (const [width, height] of [[320, 640], [375, 812], [768, 1024], [900, 900], [1280, 720], [1440, 900]] as const) {
  test(`bố cục ổn định, không tràn ngang, nút đủ 44px (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return;
      let shifts = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput) shifts += shift.value;
        }
        document.documentElement.dataset.shifts = String(shifts);
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await openHome(page);
    const film = await page.locator('.home-film').boundingBox();
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    if (width >= 900) expect(film!.x).toBeGreaterThanOrEqual(title!.x + title!.width);
    else expect(film!.y).toBeGreaterThan(title!.y + title!.height);

    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (const y of [0, end / 2, end]) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
      expect(await noOverflow(page)).toBeLessThanOrEqual(0);
      const header = await page.locator('header').boundingBox();
      expect(header!.y).toBe(0);
      expect(header!.height).toBeLessThanOrEqual(70);
    }
    const small = await page.locator('button:visible, .btn:visible, summary:visible').evaluateAll((items) =>
      items.filter((item) => {
        const rect = item.getBoundingClientRect();
        return rect.height < 43.5 || rect.width < 43.5;
      }).map((item) => item.outerHTML.slice(0, 160)));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => Number(document.documentElement.dataset.shifts ?? 0))).toBeLessThan(0.1);
  });
}

test('menu ngăn kéo mở và đóng bằng Escape (390px)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  const toggle = page.getByRole('button', { name: /menu$/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
