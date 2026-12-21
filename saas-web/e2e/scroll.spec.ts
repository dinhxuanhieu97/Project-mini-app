import type { Page } from '@playwright/test';
import { expect, openHome, test } from './fixtures';

/** Vị trí cuộn làm bật bước 01: lúc cột bước bắt đầu dính. */
const firstThreshold = (page: Page) =>
  page.evaluate(() => {
    const journey = document.querySelector('.home-journey')!;
    const inner = document.querySelector<HTMLElement>('.home-journey__inner')!;
    return journey.getBoundingClientRect().top + scrollY + parseFloat(getComputedStyle(journey).paddingTop) - parseFloat(inner.style.top);
  });

async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
  // ScrollTrigger cập nhật ở khung vẽ kế tiếp; chờ để khẳng định "chưa đổi bước" có nghĩa.
  await page.waitForTimeout(200);
}

const pressed = (page: Page) =>
  page.locator('.home-step').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-pressed')).indexOf('true'));

for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  test(`mỗi bước giữ nửa màn cuộn (${size.width}×${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(page.locator('.home-story')).toHaveAttribute('data-motion', 'ready');
    await expect(page.locator('.home-journey__inner')).toHaveAttribute('style', /top/);
    const first = await firstThreshold(page);
    const half = Math.round(size.height / 2);

    await scrollTo(page, first - 30);
    expect(await pressed(page)).toBe(-1);
    for (const index of [0, 1, 2]) {
      await scrollTo(page, first + index * half + 30);
      await expect.poll(() => pressed(page)).toBe(index);
      await scrollTo(page, first + (index + 1) * half - 30);
      if (index < 2) expect(await pressed(page)).toBe(index);
      for (const button of await page.locator('.home-step').all()) await expect(button).toBeInViewport();
    }
    await scrollTo(page, 0);
    await expect.poll(() => pressed(page)).toBe(-1);
  });
}

for (const still of [{ name: 'màn hẹp', width: 390, height: 844, reducedMotion: 'no-preference' as const }, { name: 'giảm chuyển động', width: 1440, height: 900, reducedMotion: 'reduce' as const }]) {
  test(`không dính, không chuyển động (${still.name})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: still.reducedMotion });
    await page.setViewportSize({ width: still.width, height: still.height });
    await openHome(page);
    await expect(page.locator('.home-story')).not.toHaveAttribute('data-motion', 'ready');
    await expect(page.locator('.home-journey__runway')).toBeHidden();
    await expect(page.locator('.home-journey__inner')).not.toHaveCSS('position', 'sticky');
  });
}
