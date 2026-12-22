import { expect, openHome, test } from './fixtures';

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`chọn món, giỏ, xác nhận, về thực đơn (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    await openHome(page);
    const panel = page.locator('.home-device__panel');
    const action = page.locator('.home-order__footer button');
    // Bấm bằng bàn phím, không cho trang cuộn: trên màn rộng cuộn là đổi bước, mà `click()` tự cuộn khi thử lại.
    const next = async () => {
      await action.evaluate((el) => el.focus({ preventScroll: true }));
      await page.keyboard.press('Enter');
    };

    await page.getByRole('button', { name: 'Mở thực đơn', exact: true }).click();
    await expect(panel.getByRole('radio')).toHaveCount(4);
    // Chọn món cũng bằng bàn phím: `check()` thử lại lúc máy bận sẽ tự cuộn trang, làm điện thoại đổi bước giữa chừng (S358).
    const nem = panel.getByRole('radio', { name: 'Nem rán giòn', exact: true });
    await nem.evaluate((el) => el.focus({ preventScroll: true }));
    await page.keyboard.press('Space');
    await expect(nem).toBeChecked();

    await next();
    await expect(panel.getByRole('heading', { name: 'Giỏ hàng', exact: true })).toBeVisible();
    await expect(panel.locator('.home-order__total')).toContainText('45.000 đ');

    await next();
    await expect(panel.getByRole('heading', { name: 'Đã đặt hàng', exact: true })).toBeVisible();
    await expect(panel.locator('.home-order__line')).toContainText('Nem rán giòn');

    await next();
    await expect(panel.getByRole('radio', { name: 'Nem rán giòn', exact: true })).toBeChecked();
  });
}

test('giỏ thử: thêm, bớt, tổng tiền, tối đa 9', async ({ page }) => {
  await openHome(page);
  const cart = page.locator('.home-cart');
  await cart.scrollIntoViewIfNeeded();
  const less = cart.getByRole('button', { name: 'Bớt một Cơm gà nướng mật ong' });
  const more = cart.getByRole('button', { name: 'Thêm một Cơm gà nướng mật ong' });
  await expect(less).toBeDisabled();
  await more.click();
  await cart.getByRole('button', { name: 'Thêm một Bún bò đặc biệt' }).click();
  await expect(cart.getByRole('status')).toContainText('2 món trong giỏ');
  await expect(cart.getByRole('status')).toContainText('115.000 đ');
  for (let i = 0; i < 8; i++) await more.click();
  await expect(more).toBeDisabled();
});
