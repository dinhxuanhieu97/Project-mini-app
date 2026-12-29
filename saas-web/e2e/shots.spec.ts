import { expect, openHome, test } from './fixtures';

// S360: ảnh giữ tên cũ nên trình duyệt nhớ 30 ngày; đường dẫn phải đổi theo nội dung ảnh.
test('mọi ảnh chụp tải về đều có mã phiên bản', async ({ page }) => {
  const shots: string[] = [];
  page.on('request', (request) => request.url().includes('/shots/') && shots.push(request.url()));
  // Ảnh tải trễ theo vị trí cuộn: chờ đến khi thấy yêu cầu, không đoán thời điểm.
  const loaded = (name: RegExp) => expect.poll(() => shots.some((url) => name.test(url)), { message: String(name) }).toBe(true);

  // Chuyển trang khi Next còn tải trước trang khác thì WebKit báo lượt tải bị hủy thành lỗi JavaScript: chờ mạng yên đã.
  const goto = async (path: string) => {
    await page.waitForLoadState('networkidle');
    await page.goto(path);
  };

  await openHome(page);
  if (await page.locator('.home-film img').count()) await loaded(/builder-wide/);
  await page.locator('.home-tpl-grid').scrollIntoViewIfNeeded();
  await loaded(/mau-/);
  await loaded(/nen-/);
  await page.locator('#tinh-nang').scrollIntoViewIfNeeded();
  await loaded(/bookings-wide/);
  await goto('/nganh/gao-thuc-pham');
  await loaded(/phone-gao-dong-que/);
  await goto('/giai-phap/ban-hang');
  await loaded(/-(wide|narrow)\.jpg/);

  expect(shots.filter((url) => !/\?v=[0-9a-f]{10}$/.test(url))).toEqual([]);
});
