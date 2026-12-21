import { expect, noOverflow, openHome, test } from './fixtures';

for (const size of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 900, height: 900 }, { width: 1440, height: 900 }]) {
  test(`không tràn ngang, nút đủ 44px, bố cục (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    await openHome(page);
    // Từ 900px CSS bảo đảm màn đầu cao trọn màn (S329); hẹp hơn thì tùy chiều cao chữ và phông của máy.
    if (size.width >= 900) {
      const journey = await page.locator('.home-journey h2').boundingBox();
      expect(journey!.y).toBeGreaterThanOrEqual(size.height);
    }

    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y <= height; y += 500) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
      expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    }

    const small = await page
      .locator('.home-filter button, .home-cart__controls button, #mau .hac__actions .btn')
      .evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().height).filter((h) => h < 43.5));
    expect(small).toEqual([]);
  });
}

test('menu ngăn kéo mở và đóng bằng Escape (390px)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  const toggle = page.locator('.top__toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
