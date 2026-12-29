import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { workspace } from '../content/features';
import { sampleVoices, voices } from '../content/home';
import { vi } from '../content/i18n/vi';
import { addons, freeLimits, vnd } from '../content/pricing';
import { portal } from '../content/site';
import { INTRO, journeyLength } from '../content/workspace-motion';
import { templateIndustries, templates } from '../content/templates';
import { videoSteps } from '../content/video-steps';
import { expect, noOverflow, openHome, test } from './fixtures';

const hasVideo = ['', '-en', '-zh-CN'].every((suffix) =>
  ['mp4', 'webm', 'webp'].every((ext) => existsSync(join(__dirname, '../public/video', `tao-cua-hang${suffix}.${ext}`))),
);

test('thứ tự trang chủ, lời nhắc về Zalo và liên kết Portal', async ({ page }) => {
  await openHome(page);
  const preview = process.env.E2E_BASE_URL && await page.locator('.home-voices').count();
  if (preview) {
    await expect(page.locator('.home-voices figure:not([aria-hidden]) blockquote')).toHaveText(sampleVoices.map((v) => v.quote));
  }
  await expect(page.locator('main h1, main h2')).toHaveText([
    'Cửa hàng của bạn ngay trong Zalo', 'Chọn mẫu đúng ngành của bạn', 'Một nơi để lo cả cửa hàng',
    'Bốn bước để có cửa hàng', 'Chọn gói phù hợp', 'Tùy chỉnh theo ý bạn', 'Quản lý cửa hàng ở bất cứ đâu',
    'Dữ liệu là của bạn', 'Dùng cùng công cụ quen thuộc',
    ...(voices.length || preview ? ['Khách hàng nói gì về chúng tôi'] : []),
    'Câu hỏi thường gặp', 'Mở cửa hàng của bạn hôm nay',
  ]);
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Tính năng' })).toHaveAttribute('href', '/#tinh-nang');
  await expect(page.locator('.home-hero')).toContainText('Bản chạy trong Zalo đang hoàn thiện.');
  await expect(page.locator('#mau')).toContainText(`${templates.length} mẫu cho ${templateIndustries().length} ngành`);
  await expect(page.getByRole('link', { name: `Xem ${templates.length} mẫu` })).toHaveAttribute('href', /\/kho-mau$/);
  await expect(page.locator('.home-hero').getByRole('link', { name: 'Tạo cửa hàng miễn phí' })).toHaveAttribute('href', /\/login\?che-do=dang-ky$/);
  await page.getByText('Mini App đã chạy trong Zalo chưa?').click();
  await expect(page.locator('details[open] p')).toContainText('Bản chạy trong Zalo đang hoàn thiện.');
});

test('bản xuất tĩnh không có lời khách hay thẻ giữ chỗ khi chưa có dữ liệu', async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL || voices.length > 0, 'Chỉ kiểm bản xuất tĩnh khi chưa có lời khách');
  await openHome(page);
  await expect(page.locator('.home-voices, main blockquote')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('nội dung mẫu');
  for (const { name } of sampleVoices) expect(await page.content()).not.toContain(name);
});

/** Tên miền Portal đổi theo NEXT_PUBLIC_PORTAL_URL lúc build nên chỉ so đường dẫn. */
const portalPath = (href: string) => {
  const { pathname, search } = new URL(href);
  return new RegExp(`^https?://[^/]+${(pathname + search).replace('?', '\\?')}$`);
};

test('giá và hạn mức khớp bảng giá, các nút đi đúng trang', async ({ page }) => {
  await openHome(page);
  const cards = page.locator('.home-plans article');
  await expect(cards.locator('h3')).toHaveText(['Miễn phí', 'Thêm dung lượng', 'Thêm chi nhánh']);
  await expect(cards.first().locator('.home-plan__price')).toHaveText(vnd(0));
  for (const [i, limit] of freeLimits.entries()) {
    const row = cards.first().locator('li').nth(i);
    await expect(row).toContainText(limit.value);
    await expect(row).toContainText(limit.label, { ignoreCase: true });
  }
  for (const [i, prefix] of ['storage-', 'branch-'].entries()) {
    const card = cards.nth(i + 1);
    const group = addons.filter((a) => a.key.startsWith(prefix));
    await expect(card.locator('.home-plan__price')).toHaveText(`Từ ${vnd(Math.min(...group.map((a) => a.credit)))}`);
    await expect(card.locator('li')).toHaveCount(group.length);
    for (const item of group) await expect(card.locator('li').filter({ hasText: item.name })).toContainText(vnd(item.credit));
    await expect(card.getByRole('link', { name: 'Xem chi tiết' })).toHaveAttribute('href', '/bang-gia');
  }
  for (const [section, name, href] of [
    ['needs', 'Xem trình dựng', '/trinh-dung'],
    ['plans', 'Tạo cửa hàng miễn phí', portal.register],
    ['anywhere', 'Trải nghiệm thử', portal.register],
    ['data', 'Xem câu hỏi về bảo mật', '/faq'],
    ['tools', 'Xem hướng dẫn', '/huong-dan'],
    ['try', 'Tạo cửa hàng miễn phí', portal.register],
    ['try', 'Đăng nhập', portal.login],
    ['try', 'Xem câu hỏi thường gặp', '/faq'],
  ] as const) {
    await expect(page.locator(`.home-${section}`).getByRole('link', { name, exact: true })).toHaveAttribute('href', href.startsWith('/') ? href : portalPath(href));
  }
});

test('bố cục các khối mới và vị trí gói Miễn phí theo chiều rộng màn hình', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  for (const width of [320, 375, 768, 900, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    const targets = await page.locator('.home-pair a, .home-plans a, .home-anywhere a, .home-try a').evaluateAll((links) =>
      links.filter((link) => {
        const { width, height } = link.getBoundingClientRect();
        return width < 44 || height < 44;
      }).map((link) => link.textContent));
    expect(targets).toEqual([]);
    if (width < 768) {
      for (const pair of await page.locator('.home-pair').all()) {
        const [copy, image] = await pair.locator(':scope > div').evaluateAll((items) =>
          items.map((item) => item.getBoundingClientRect().toJSON()));
        expect(copy.bottom).toBeLessThan(image.top);
      }
      const sizes = await page.locator('.home-tools__orbit span').evaluateAll((items) =>
        items.map((item) => parseFloat(getComputedStyle(item).fontSize)));
      expect(sizes).toHaveLength(5);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
    }
    const [free, storage, branch] = await page.locator('.home-plans article').evaluateAll((cards) =>
      cards.map((card) => card.getBoundingClientRect().toJSON()));
    if (width >= 900) {
      expect(storage.right).toBeLessThan(free.left);
      expect(free.right).toBeLessThan(branch.left);
      expect(free.height).toBeGreaterThan(Math.max(storage.height, branch.height));
    } else {
      expect(free.bottom).toBeLessThan(storage.top);
    }
  }
});

test.describe('chạm trên điện thoại', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test('lọc, bỏ lọc rồi đăng ký', async ({ page }) => {
    await openHome(page);
    const gallery = page.locator('#mau');
    await gallery.getByRole('button', { name: /^F&B/ }).tap();
    await expect(gallery.getByRole('link', { name: 'Dùng mẫu Bếp Góc Phố' })).toHaveAttribute('href', /\/fnb\/tao$/);
    await gallery.getByRole('button', { name: /^Tất cả/ }).tap();
    await expect(gallery.getByRole('button', { name: /^Xem thêm/ })).toBeVisible();
    await page.route('**/login?che-do=dang-ky', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Đăng ký</h1>' }));
    await page.locator('.home-hero').getByRole('link', { name: 'Tạo cửa hàng miễn phí' }).tap();
    await expect(page).toHaveURL(/\/login\?che-do=dang-ky$/);
  });
});

test('giảm chuyển động, ảnh dự phòng hoặc video có thể tua khi dừng', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
  await expect(page.locator('#mau li').first()).toHaveCSS('animation-name', 'none');
  const film = page.locator('.home-film');
  const player = film.locator('video');
  if (!hasVideo) {
    await expect(film.getByRole('img')).toHaveAttribute('src', /builder-wide\.jpg/);
    await expect(film.getByRole('button')).toHaveCount(0);
    return;
  }
  await expect(player).toHaveJSProperty('autoplay', false);
  await expect(player).toHaveJSProperty('paused', true);
  await expect(player).toHaveAttribute('poster', /tao-cua-hang\.webp$/);
  await expect(player).toHaveJSProperty('controls', true);
  // Chú thích theo video khi tua bằng thanh phát của trình duyệt.
  for (const step of [...videoSteps].reverse()) {
    await player.evaluate((el: HTMLVideoElement, at) => { el.currentTime = at; }, step.start + 0.1);
    await expect(film.locator('figcaption strong')).toHaveText(step.title);
    await expect(player).toHaveJSProperty('paused', true);
  }
});

test('video tự chạy, tắt tiếng và dừng khi đổi tùy chọn chuyển động', async ({ page }) => {
  test.skip(!hasVideo, 'Chưa quay video Portal');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openHome(page);
  const video = page.locator('.home-film video');
  await expect(video).toHaveJSProperty('muted', true);
  await expect(video).toHaveJSProperty('loop', true);
  await expect(video).toHaveJSProperty('playsInline', true);
  await expect(video).toHaveJSProperty('autoplay', true);
  await expect(video).toHaveJSProperty('paused', false);
  await expect(video).toHaveJSProperty('controls', false);
  await expect(page.locator('.home-film').getByRole('button')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(video).toHaveJSProperty('paused', true);
});

test('màn chờ hiện lúc mở trang rồi tự tắt, không hiện ở trang con', async ({ page }) => {
  // Giữ ảnh bìa video lại: màn chờ vẫn phải tắt sau 2,5 giây.
  await page.route('**/video/**', () => {});
  await page.goto('/', { waitUntil: 'commit' });
  const loader = page.getByRole('status', { name: 'Đang tải trang' });
  await expect(loader).toBeVisible();
  await expect(loader).toBeHidden({ timeout: 5000 });
  await expect(page.locator('.home-hero__grid > div')).toHaveCSS('opacity', '1');
  await page.goto('/bang-gia');
  await expect(page.locator('html')).not.toHaveAttribute('data-loading');
});

test('khối hiện dần khi cuộn tới, hết trang không còn khối ẩn', async ({ page }) => {
  // Quét hết trang từng 300px, mỗi bước chờ hai khung hình: máy CI chậm cần hơn 30 giây.
  test.slow();
  await openHome(page);
  const title = page.getByRole('heading', { name: 'Bốn bước để có cửa hàng' });
  await expect(title).toHaveCSS('opacity', '0');
  await title.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 400);
  await expect(title).toHaveCSS('opacity', '1');
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= height; y += 300) {
    // Chờ hai khung hình: IntersectionObserver chỉ tính lúc vẽ, máy CI chậm có khi 50ms chưa vẽ lần nào.
    await page.evaluate((top) => new Promise<void>((done) => {
      window.scrollTo({ top, behavior: 'instant' });
      requestAnimationFrame(() => requestAnimationFrame(() => done()));
    }), y);
  }
  await expect(page.locator('[data-fade="wait"]')).toHaveCount(0);
});

test('chuyển động GSAP: đầu trang lùi lại, ba máy xòe ra theo tay cuộn', async ({ page }) => {
  await openHome(page);
  const copy = page.locator('.home-hero__grid > div');
  const lean = () => page.locator('.home-needs__phones > div').first().evaluate((el) => {
    const { a, b } = new DOMMatrix(getComputedStyle(el).transform);
    return Math.round(Math.atan2(b, a) * 180 / Math.PI);
  });
  await expect(copy).toHaveCSS('opacity', '1');
  // GSAP tải xong thì ba máy chồng lên nhau, chờ cuộn tới.
  await expect.poll(lean).toBe(0);
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  await expect.poll(() => copy.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(0.8);
  await page.locator('.home-needs').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect.poll(lean).toBe(-12);
  // Tiêu đề tách từ để chạy xong phải trở lại nguyên vẹn cho trình đọc màn hình.
  const heading = page.locator('.home-needs h2');
  await expect(heading).toHaveText('Tùy chỉnh theo ý bạn');
  await expect(heading.locator('div')).toHaveCount(0);
  // Bật giảm chuyển động giữa chừng: mọi thứ về bố cục tĩnh.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(copy).toHaveCSS('opacity', '1');
  expect(await lean()).toBe(-12);
});

test('khu Tính năng: mỗi lần cuộn sang đúng một slide, hết slide thì trang trôi tiếp', async ({ page }) => {
  // Riêng các khoảng nghỉ đã gần 7 giây; máy CI chậm chạy quá 30 giây.
  test.slow();
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHome(page);
  const journey = page.locator('.home-journey');
  const top = await journey.evaluate((el) => scrollY + el.getBoundingClientRect().top);
  const shown = () => journey.locator('.home-journey__text').evaluateAll((items) => items.findIndex((el) => Number(getComputedStyle(el).opacity) > 0.95));
  await expect(page.locator('.home-film')).toHaveAttribute('style', /perspective/);
  await page.mouse.move(640, 400);
  // Còn cách mép khu 60px: cuộn mạnh vẫn dừng ở tiêu đề khu, không nhảy qua.
  await page.evaluate((y) => window.scrollTo({ top: y - 60, behavior: 'instant' }), top);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(Math.round(top));
  for (let i = 0; i < 5; i += 1) {
    await page.waitForTimeout(250);
    await page.mouse.wheel(0, 120);
    await expect.poll(shown).toBe(i);
    await page.waitForTimeout(700);
    expect(await shown()).toBe(i);
  }
  await page.mouse.wheel(0, -120);
  await expect.poll(shown).toBe(3);
  await page.waitForTimeout(700);
  await page.keyboard.press('PageDown');
  await expect.poll(shown).toBe(4);
  await page.waitForTimeout(700);
  const last = await page.evaluate(() => scrollY);
  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(last + 500);
});

test('khu Tính năng: quán tính bàn di chuột không nhảy cóc slide', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHome(page);
  await expect(page.locator('.home-film')).toHaveAttribute('style', /perspective/);
  const journey = page.locator('.home-journey');
  // Cuộn tới khi khu đứng yên đúng mép màn: ảnh phía trên tải muộn đẩy khu xuống thì cả cú vuốt bị tính là "đi vào khu".
  await expect(async () => {
    await journey.evaluate((el) => window.scrollTo({ top: scrollY + el.getBoundingClientRect().top, behavior: 'instant' }));
    await page.waitForTimeout(500);
    expect(Math.abs(await journey.evaluate((el) => el.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
  }).toPass();
  // Một cú vuốt hai ngón: lực tăng rồi giảm dần trong khoảng 1,3 giây.
  // Giờ của từng sự kiện cách đều 16ms như chuột thật: máy CI khựng quá 110ms thì mã coi là cú vuốt mới.
  const seen = await page.evaluate(async () => {
    const at = () => `y=${Math.round(scrollY)} top=${Math.round(document.querySelector('.home-journey')!.getBoundingClientRect().top)} h=${document.documentElement.scrollHeight}`;
    const before = at();
    const trail: string[] = [];
    let taken = 0;
    const start = performance.now();
    for (let i = 0; i < 80; i += 1) {
      const deltaY = i < 6 ? 10 + i * 14 : 80 * 0.94 ** (i - 6);
      const wheel = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
      Object.defineProperty(wheel, 'timeStamp', { value: start + i * 16 });
      document.elementFromPoint(640, 400)!.dispatchEvent(wheel);
      if (wheel.defaultPrevented) taken += 1;
      if (i % 20 === 0) trail.push(`#${i} ${at()}`);
      await new Promise((done) => { setTimeout(done, 16); });
    }
    return `trước: ${before}; giữ ${taken}/80 sự kiện; ${trail.join('; ')}; cuối: ${at()}`;
  });
  // Chờ trang trượt xong chứ không chụp sau 500ms: máy CI có lúc vẽ chưa tới 2 khung/giây, mà GSAP chỉ tính 33ms cho mỗi khung trễ.
  const shown = () => journey.locator('.home-journey__text').evaluateAll((items) => items.map((el) => Math.round(Number(getComputedStyle(el).opacity))));
  await expect.poll(shown, { message: seen, timeout: 30_000 }).toEqual([1, 0, 0, 0, 0]);
  // Không trôi tiếp sang mục hai.
  await page.waitForTimeout(1500);
  expect(await shown()).toEqual([1, 0, 0, 0, 0]);
});

for (const [width, height, road] of [[1280, 720, 'x'], [375, 760, 'y']] as const) {
  test(`cửa hàng chạy tới cuối đường thì tung hoa giấy, xong tự dọn (${width}px)`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height });
    await openHome(page);
    await expect(page.locator('.home-film')).toHaveAttribute('style', /perspective/);
    const lane = page.locator(`.home-road--${road}`);
    const papers = lane.locator('.home-road__party i');
    await expect(lane.locator('.home-road__goal')).toHaveCount(1);
    await expect(papers).toHaveCount(0);
    // Đặt lại nếu chưa tới đích: trang xê dịch sau khi cuộn thì cửa hàng dừng giữa đường.
    await expect(async () => {
      // Về đầu trang trước: hoa giấy chỉ bắn lại khi cửa hàng đã lùi khỏi đích.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(1200);
      await lane.evaluate((el) => window.scrollTo({ top: scrollY + el.getBoundingClientRect().bottom - innerHeight * 0.4, behavior: 'instant' }));
      await expect.poll(() => papers.count(), { timeout: 6000 }).toBeGreaterThan(20);
    }).toPass({ timeout: 30_000 });
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    await expect(papers).toHaveCount(0, { timeout: 6000 });
  });
}

test('màn hẹp: cuộn qua đầu trang, video không đè lên nút', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openHome(page);
  await expect(page.locator('.home-film')).toHaveAttribute('style', /perspective/);
  await page.evaluate(() => window.scrollTo({ top: 350, behavior: 'instant' }));
  await page.waitForTimeout(900);
  const [note, film] = await Promise.all([page.locator('.home-hero .note').boundingBox(), page.locator('.home-film').boundingBox()]);
  expect(note!.y + note!.height).toBeLessThan(film!.y);
});

test('không tải được GSAP thì trang vẫn đủ nội dung', async ({ page }) => {
  test.skip(!!process.env.E2E_BASE_URL, 'Bản dev tải mã theo cách khác, chỉ kiểm bản xuất tĩnh');
  let blocked = 0;
  await page.route('**/_next/static/chunks/**', async (route) => {
    const response = await route.fetch();
    if (!(await response.text()).includes('_gsap')) return route.fulfill({ response });
    blocked += 1;
    return route.abort();
  });
  await openHome(page);
  expect(blocked).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Bốn bước để có cửa hàng' })).toHaveCSS('opacity', '1');
  // Khu Tính năng ghim màn vẫn chuyển được sang từng mục.
  const journey = page.locator('.home-journey');
  await journey.evaluate((el) => window.scrollTo({ top: scrollY + el.getBoundingClientRect().bottom - innerHeight, behavior: 'instant' }));
  await expect(journey.locator('.home-journey__text').last()).toHaveCSS('opacity', '1');
});

test('giảm chuyển động: không có màn chờ, không ẩn khối nào', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'Đang tải trang' })).toBeHidden();
  await expect(page.locator('[data-fade="wait"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Bốn bước để có cửa hàng' })).toHaveCSS('opacity', '1');
  await expect(page.locator('.home-road__pin[data-wait]')).toHaveCount(0);
  await expect(page.locator('.home-road__cart:visible')).toHaveCount(0);
});

test('vòng công cụ quay, chữ vẫn đứng thẳng; giảm chuyển động thì đứng yên', async ({ page }) => {
  await openHome(page);
  const orbit = page.locator('.home-tools__orbit');
  await orbit.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  const angles = () => orbit.evaluate((el) => {
    const turn = (item: Element) => parseFloat(getComputedStyle(item).rotate) || 0;
    const ring = turn(el.querySelector('.home-tools__ring')!);
    return { ring, tilt: [...el.querySelectorAll('span')].map((item) => Math.abs((ring + turn(item)) % 360)) };
  });
  const first = await angles();
  await page.waitForTimeout(600);
  const next = await angles();
  expect(next.ring).toBeGreaterThan(first.ring);
  // Cộng góc vòng với góc ô phải ra 0 (hoặc tròn 360).
  for (const tilt of next.tilt) expect(Math.min(tilt, 360 - tilt)).toBeLessThan(0.5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await angles()).ring).toBe(0);
});

for (const [width, visible] of [[1280, 3], [768, 2], [375, 1]] as const) {
  test(`slide lời khách: nút, chấm và vuốt (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHome(page);
    test.skip(!(await page.locator('.home-voices').count()), 'Bản build ẩn khu này khi chưa có lời khách thật; chạy trên bản dev');
    const voicesArea = page.locator('.home-voices');
    const cards = voicesArea.locator('figure:not([aria-hidden])');
    const total = await cards.count();
    const dots = voicesArea.locator('.home-voices__dots i');
    const next = voicesArea.getByRole('button', { name: 'Lời tiếp theo' });
    const prev = voicesArea.getByRole('button', { name: 'Lời trước' });
    // Tên các thẻ đang nằm trọn trong khung, theo thứ tự nhìn thấy.
    const seen = () => voicesArea.locator('.home-voices__track').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.children].filter((card) => {
        const { left, right } = card.getBoundingClientRect();
        return left >= box.left - 1 && right <= box.right + 1;
      }).map((card) => card.querySelector('strong')!.textContent);
    });
    const names = await cards.locator('strong').allTextContents();
    const inView = (from: number) => Array.from({ length: visible }, (_, k) => names[(from + k) % total]);
    await voicesArea.scrollIntoViewIfNeeded();
    await expect(dots).toHaveCount(total);
    // Đi quá một vòng về phía trước rồi lùi: không bao giờ tới đầu cụt.
    for (let i = 1; i <= total + 2; i++) {
      await next.click();
      await expect(dots.nth(i % total)).toHaveAttribute('data-on', '');
      expect(await seen()).toEqual(inView(i));
    }
    for (let i = total + 1; i >= total - 2; i--) {
      await prev.click();
      await expect(dots.nth(i % total)).toHaveAttribute('data-on', '');
      expect(await seen()).toEqual(inView(i));
    }
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  });
}

test('nút lên đầu trang: ẩn ở màn đầu, đưa về đầu trang', async ({ page }) => {
  await openHome(page);
  const up = page.getByRole('button', { name: 'Lên đầu trang' });
  await expect(up).toBeHidden();
  await page.locator('.foot__end').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect(up).toBeVisible();
  // Ở cuối trang nút không che liên kết đăng nhập.
  const [button, last] = await Promise.all([up.boundingBox(), page.locator('.foot__end a').boundingBox()]);
  expect(last!.y + last!.height).toBeLessThanOrEqual(button!.y);
  await up.click();
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 10_000 }).toBe(0);
  await expect(up).toBeHidden();
});

test('slide lời khách tự chạy, rê chuột vào thì dừng', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const area = page.locator('.home-voices');
  test.skip(!(await area.count()), 'Bản build ẩn khu này khi chưa có lời khách thật; chạy trên bản dev');
  const track = area.locator('.home-voices__track');
  const left = () => track.evaluate((el) => el.scrollLeft);
  await track.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.mouse.move(2, 2);
  const start = await left();
  await expect.poll(async () => await left() - start, { timeout: 12_000 }).toBeGreaterThan(100);
  await track.hover();
  await page.waitForTimeout(900); // lượt trượt đang dở chạy xong
  const held = await left();
  await page.waitForTimeout(5600);
  expect(await left()).toBe(held);
});

test('slide lời khách kéo được bằng chuột cả hai chiều, qua cả chỗ nối vòng', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHome(page);
  const area = page.locator('.home-voices');
  test.skip(!(await area.count()), 'Bản build ẩn khu này khi chưa có lời khách thật; chạy trên bản dev');
  const track = area.locator('.home-voices__track');
  await track.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(1200);
  const box = (await track.boundingBox())!;
  const on = () => area.locator('.home-voices__dots i').evaluateAll((dots) => dots.findIndex((dot) => dot.hasAttribute('data-on')));
  const drag = async (by: number) => {
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2 - by / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(x + by * i / 10, y);
    await page.waitForTimeout(120); // dừng tay rồi mới nhả: không có đà
    await page.mouse.up();
  };
  expect(await on()).toBe(0);
  const card = await track.evaluate((el) => el.children[1]!.getBoundingClientRect().left - el.children[0]!.getBoundingClientRect().left);
  await drag(card);
  await expect.poll(on).toBe(5);
  await page.waitForTimeout(900);
  await drag(-card * 2);
  await expect.poll(on).toBe(1);
  await page.waitForTimeout(900);
  // Đứng đúng mép một thẻ, không lưng chừng.
  expect(await track.evaluate((el, w) => { const rest = el.scrollLeft % w; return Math.min(rest, w - rest); }, card)).toBeLessThan(2);
  await expect(track).not.toHaveAttribute('data-drag');
});

test('câu hỏi thường gặp đóng mở êm, bấm dồn vẫn đúng trạng thái', async ({ page }) => {
  await openHome(page);
  const item = page.locator('.home-faq details').first();
  const summary = item.locator('summary');
  await summary.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  const height = () => item.evaluate((el) => el.getBoundingClientRect().height);
  const closed = await height();
  // Đặt hiệu ứng đứng ở 100ms rồi đo: hẹn giờ thì máy chậm chưa kịp vẽ khung nào.
  const mid = await summary.evaluate((el: HTMLElement) => {
    el.click();
    const [run] = el.parentElement!.getAnimations();
    run!.pause();
    run!.currentTime = 100;
    const at = el.parentElement!.getBoundingClientRect().height;
    run!.play();
    return at;
  });
  await expect(item).toHaveAttribute('open', '');
  await item.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const open = await height();
  expect(mid).toBeGreaterThan(closed);
  expect(mid).toBeLessThan(open);
  // Đóng, mở, đóng liền tay: kết thúc là đóng.
  await summary.evaluate(async (el: HTMLElement) => {
    for (let i = 0; i < 3; i++) {
      el.click();
      await new Promise((done) => { setTimeout(done, 80); });
    }
  });
  await expect(item).not.toHaveAttribute('open');
  expect(Math.abs(await height() - closed)).toBeLessThan(1);
  await summary.press('Enter');
  await expect(item).toHaveAttribute('open', '');
});

for (const [width, height, name] of [[1280, 800, 'x'], [768, 1024, 'x'], [375, 812, 'y']] as const) {
  test(`lộ trình bốn bước: ghim sáng dần theo cuộn (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHome(page);
    const map = page.locator('.home-roadmap');
    const road = map.locator(`.home-road--${name}`);
    const waiting = road.locator('.home-road__pin[data-wait]');
    await expect(road).toBeVisible();
    await expect(map.locator('.home-road:visible')).toHaveCount(1);
    await expect(map.getByRole('listitem')).toHaveCount(4);
    const place = (part: number) => road.evaluate((el, p) => {
      const box = el.getBoundingClientRect();
      window.scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight * p, behavior: 'instant' });
    }, part);
    // Đặt lại nếu chưa đúng: ảnh phía trên tải xong muộn làm trang xê dịch sau khi đã cuộn tới chỗ.
    for (const [part, left] of [[1.6, 4], [0.65, 2], [0.1, 0]] as const) {
      await expect(async () => {
        await place(part);
        await expect(waiting).toHaveCount(left, { timeout: 2000 });
      }).toPass({ timeout: 15_000 });
    }
  });
}

for (const [width, height] of [[1280, 800], [375, 812]] as const) {
  test(`khu Tính năng ghim màn, đổi từng mục theo cuộn (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHome(page);
    const work = page.locator('#tinh-nang');
    const scroll = (part: number) => work.evaluate((el, p) => {
      const box = el.getBoundingClientRect();
      window.scrollTo({ top: scrollY + box.top + (box.height - innerHeight) * p, behavior: 'instant' });
    }, part);
    await scroll(0);
    await expect(work.locator('.home-journey__intro')).toHaveCSS('opacity', '1');
    for (const [i, title] of workspace.map((w) => w.title).entries()) {
      await scroll((i + 0.3 + INTRO) / journeyLength(workspace.length));
      await expect(work.locator('.home-journey__text').filter({ hasText: title })).toHaveCSS('opacity', '1');
      await expect(work.locator('.home-window').nth(i)).toHaveCSS('opacity', '1');
      await expect(work.locator('.home-journey__pin')).toBeInViewport({ ratio: 0.99 });
      await expect.poll(() => work.locator('img').nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
  });
}

test('mục lục Tính năng bấm là tới đúng mục', async ({ page }) => {
  await openHome(page);
  const work = page.locator('#tinh-nang');
  await work.scrollIntoViewIfNeeded();
  const button = work.getByRole('button', { name: 'Lịch hẹn' });
  await button.click();
  await expect(button).toHaveAttribute('aria-current', 'step');
  await expect(work.locator('.home-journey__text').last()).toHaveCSS('opacity', '1');
});

test('giảm chuyển động: khu Tính năng xếp dọc, hiện đủ các mục', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  const work = page.locator('#tinh-nang');
  await expect(work.locator('.home-journey__pin')).toHaveCSS('position', 'relative');
  for (const item of await work.locator('.home-journey__text, .home-window').all()) await expect(item).toHaveCSS('opacity', '1');
});
