import { templates } from '../content/templates';
import { expect, openHome, test } from './fixtures';

test('ảnh mẫu chỉ tải khi cuộn gần; Xem thêm, lọc ngành, liên kết', async ({ page }) => {
  const shots: string[] = [];
  await page.setViewportSize({ width: 1280, height: 450 });
  page.on('request', (request) => /\/shots\/(mau|nen)-/.test(request.url()) && shots.push(request.url()));
  await openHome(page);
  expect(shots).toEqual([]);

  const section = page.locator('#mau');
  await section.scrollIntoViewIfNeeded();
  const cards = section.locator('.hac');
  await expect(cards).toHaveCount(12);
  await section.getByRole('button', { name: /^Xem thêm \d+ mẫu$/ }).click();
  await expect(cards).toHaveCount(templates.length);
  expect(shots.length).toBeGreaterThan(0);

  const estate = section.getByRole('button', { name: /^Bất động sản/ });
  await estate.click();
  await expect(estate).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(3);
  await expect(cards.locator('.hac__badge')).toHaveText(['Bất động sản', 'Bất động sản', 'Bất động sản']);
  await expect(section.getByRole('status')).toHaveText('3 mẫu ngành Bất động sản');

  // Bàn phím.
  await section.getByRole('button', { name: /^Vận tải/ }).press('Enter');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.hac__cover')).toHaveAttribute('href', /\/kho-mau\/nha-xe-duong-may$/);
  const use = cards.getByRole('link', { name: 'Dùng mẫu Xe Đường Mây' });
  await expect(use).toHaveAttribute('href', /\/kho-mau\/nha-xe-duong-may\/tao$/);
  await expect(cards.locator('.hac__actions')).toHaveCSS('opacity', '0');
  await use.focus();
  await expect(cards.locator('.hac__actions')).toHaveCSS('opacity', '1');
});

test.describe('màn cảm ứng', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('nút trên thẻ mẫu luôn hiện', async ({ page }) => {
    await openHome(page);
    await page.locator('#mau').scrollIntoViewIfNeeded();
    await expect(page.locator('#mau .hac__actions').first()).toHaveCSS('opacity', '1');
  });
});
