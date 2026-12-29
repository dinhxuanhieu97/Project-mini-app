import { voices } from '../content/home';
import { homePath, LOCALE_NAMES, openLocales } from '../content/i18n/locales';
import { expect, noOverflow, openHome, test } from './fixtures';

const configured = openLocales(process.env.NEXT_PUBLIC_WEB_LOCALES, false);

for (const [locale, og] of [['en', 'en_US'], ['zh-CN', 'zh_CN']] as const) {
  test(`thứ tự tiêu đề và tình trạng bản Zalo trên /${locale}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/${locale}`);
    const reviews = voices.length > 0 || await page.locator('.home-voices').count() > 0;
    const headings = locale === 'en' ? [
      'Your shop right in Zalo', 'Find a template for your industry', 'Run your shop in one place',
      'Open your shop in four steps', 'Choose the right plan', 'Make your shop your own',
      'Manage your shop from anywhere', 'Your data belongs to you', 'Use the tools you know',
      ...(reviews ? ['What customers say about us'] : []),
      'Frequently asked questions', 'Open your shop today',
    ] : [
      '您的店铺就在 Zalo 里', '选择适合您行业的模板', '在一个后台管理整家店铺',
      '四步开店', '选择适合您的套餐', '随心装修店铺', '随时随地管理店铺',
      '店铺数据归您所有', '继续使用熟悉的工具',
      ...(reviews ? ['看看客户怎么评价我们'] : []),
      '常见问题', '今天就开店',
    ];
    // So nguyên văn để bắt cả khoảng trắng thừa ở hai bên nét cọ.
    expect(await page.locator('main h1, main h2').allTextContents()).toEqual(headings);
    const note = locale === 'en'
      ? 'We’re still working on the version that runs in Zalo.'
      : '在 Zalo 内运行的版本仍在完善中。';
    await expect(page.locator('.home-hero .note')).toContainText(note);
    await expect(page.locator('.home-faq details').nth(1).locator('p')).toContainText(note);
  });

  for (const [width, height] of [[320, 640], [375, 812], [768, 1024], [1280, 720]] as const) {
    test(`/${locale} không tràn trang hay tràn nút ở ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await noOverflow(page)).toBeLessThanOrEqual(0);
      const overflow = await page.locator(':is(header, main, footer) :is(.btn, button):visible').evaluateAll((buttons) =>
        buttons.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
      expect(overflow).toEqual([]);
    });
  }

  test(`trang chủ /${locale} có đúng ngôn ngữ, liên kết và ảnh quản trị`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/${locale}`);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', og);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/${locale}$`));
    await expect(page.locator('header')).toHaveClass(/top--home/);
    for (const area of ['header', 'footer']) {
      await expect(page.locator(`${area} .brand`).first()).toHaveAttribute('href', homePath(locale));
      await expect(page.locator(`${area} a[href$="#tinh-nang"]`)).toHaveAttribute('href', `/${locale}#tinh-nang`);
      await expect(page.locator(`${area} a[href="/bang-gia"]`)).toHaveAttribute('hreflang', 'vi');
    }
    // Mọi liên kết sang Portal phải kèm ngôn ngữ, sót một nút là khách rơi về tiếng Việt (S567).
    const toPortal = await page.locator('a[href*="/login"], a[href*="/kho-mau"]').evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));
    expect(toPortal.length).toBeGreaterThan(20);
    expect(toPortal.filter((href) => new URL(href).searchParams.get('ngon-ngu') !== locale)).toEqual([]);
    await expect(page.locator('#tinh-nang img')).toHaveCount(5);
    for (const shot of ['builder', 'products', 'orders', 'payments', 'bookings']) {
      await expect(page.locator(`#tinh-nang img[src*="/${shot}-wide-${locale}.jpg"]`)).toHaveCount(1);
    }
    const film = page.locator('.home-film');
    if (await film.locator('video').count()) {
      const movie = `/video/tao-cua-hang-${locale}`;
      await expect(film.locator('video')).toHaveAttribute('poster', `${movie}.webp`);
      for (const ext of ['webm', 'mp4']) await expect(film.locator(`source[type="video/${ext}"]`)).toHaveAttribute('src', `${movie}.${ext}`);
    } else {
      await expect(film.locator('img')).toHaveAttribute('src', new RegExp(`/builder-wide-${locale}\\.jpg`));
    }
  });
}

test('bản xuất tĩnh chỉ giới thiệu ngôn ngữ đã mở', async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, 'Chỉ kiểm cấu hình của bản xuất tĩnh');
  await openHome(page);
  const root = /^https?:\/\/[^/]+\/?$/; // Next bỏ dấu / cuối của trang gốc
  const alternates = page.locator('link[rel="alternate"][hreflang]');
  if (configured.length === 1) {
    await expect(page.locator('.locale-pick, .locale-links')).toHaveCount(0);
    await expect(alternates).toHaveCount(0);
    return;
  }
  await expect(page.locator('.locale-pick button:visible')).toHaveCount(1);
  await expect(alternates).toHaveCount(configured.length + 1);
  for (const locale of configured) {
    await expect(page.locator(`link[hreflang="${locale}"]`)).toHaveAttribute('href', locale === 'vi' ? root : new RegExp(`${homePath(locale)}$`));
  }
  await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', root);
});

test('đổi ngôn ngữ bằng bàn phím, Esc trả focus, bấm ngoài đóng danh sách', async ({ page }) => {
  await openHome(page);
  const picker = page.locator('.locale-pick:visible');
  const button = picker.getByRole('button');
  test.skip(!(await picker.count()), 'Chưa mở thêm ngôn ngữ');
  await button.press('Enter');
  const links = picker.getByRole('link');
  await expect(links.first()).toBeFocused();
  await expect(links.first()).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(links.last()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await page.locator('main h1').click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.press('Enter');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  const target = links.nth(1);
  await expect(target).toBeFocused();
  const lang = await target.getAttribute('lang');
  expect(['en', 'zh-CN']).toContain(lang);
  await expect(target).toHaveAttribute('hreflang', lang!);
  await expect(target).toHaveAttribute('href', `/${lang}`);
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', lang!);
});

for (const width of [600, 768, 1024, 1079]) {
  test(`máy tính bảng ${width}px thấy đúng một nút ngôn ngữ trên thanh đầu, không cần mở menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'networkidle' });
    test.skip(!(await page.locator('.top__locale').count()), 'Chưa mở thêm ngôn ngữ');
    const button = page.locator('.locale-pick button:visible');
    await expect(button).toHaveCount(1);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await button.click();
    await page.locator('.top__locale .locale-links a').nth(1).click();
    await expect(page.locator('html')).not.toHaveAttribute('lang', 'vi');
  });
}

test('ngăn kéo trang con hiện sẵn tên ngôn ngữ ở 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/faq', { waitUntil: 'networkidle' });
  const group = page.locator('.top__nav > .locale-links');
  test.skip(!(await group.count()), 'Chưa mở thêm ngôn ngữ');
  await page.locator('.top__toggle').click();
  await expect(group).toBeVisible();
  if (!process.env.E2E_BASE_URL) await expect(group.locator('a')).toHaveText(configured.map((l) => LOCALE_NAMES[l]));
  for (const link of await group.locator('a').all()) {
    const box = await link.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  }
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  const target = group.locator('a').nth(1);
  const href = await target.getAttribute('href');
  await target.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});
