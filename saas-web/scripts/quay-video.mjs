// Chạy từ worktree bằng Node 24. Không dùng db:setup (lệnh đó tạo cả DB dev và test chung).
import { execFileSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';

const web = resolve(import.meta.dirname, '..');
const { Client } = createRequire(join(web, '../saas-api/package.json'))('pg');
const ffmpeg = '/opt/homebrew/bin/ffmpeg';
const fps = 25;
const size = { width: 1280, height: 800 };
const database = 'saas_video_dev';
// Dữ liệu người quay gõ vào. Nhãn trên màn lấy từ bộ chữ của Portal; dữ liệu demo của mẫu luôn là tiếng Việt.
const typed = {
  vi: { shops: ['Bếp Mộc', 'Bếp Nhà Mai', 'Bếp Tháng Tư'], product: 'Cơm gà nướng mật ong đặc biệt' },
  en: { shops: ['Mai Kitchen'], product: 'Honey grilled chicken rice' },
  'zh-CN': { shops: ['小梅厨房'], product: '蜜汁烤鸡饭' },
};
export const locales = (process.env.VIDEO_LOCALES ?? 'vi').split(',');
const movieName = (locale) => (locale === 'vi' ? 'tao-cua-hang' : `tao-cua-hang-${locale}`);
export async function portalText(locale) {
  const read = async (name) => JSON.parse(await readFile(join(web, `../saas-portal/messages/${locale}/${name}.json`), 'utf8'));
  const [auth, bookings, builder, common, content, orders, overview, payments, shell, templates] = await Promise.all(
    ['auth', 'bookings', 'builder', 'common', 'content', 'orders', 'overview', 'payments', 'shell', 'templates'].map(read));
  return { auth, bookings, builder, common, content, orders, overview, payments, shell, templates };
}

export function localConfig() {
  const portal = new URL(process.env.PORTAL_URL ?? 'http://localhost:3562');
  if (portal.protocol !== 'http:' || portal.hostname !== 'localhost' || portal.href !== portal.origin + '/') {
    throw new Error('PORTAL_URL phải là http://localhost:<cổng>, không có đường dẫn hay thông tin đăng nhập.');
  }
  const url = new URL(process.env.DATABASE_URL ?? 'postgres://saas_app@localhost:5562/saas_video_dev');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1'].includes(url.hostname)
      || url.pathname !== '/' + database || url.username !== 'saas_app' || url.search || url.hash) {
    throw new Error('Chỉ dùng saas_app trên DB saas_video_dev ở localhost.');
  }
  // Tách tham số, không chuyển tiếp connection string hoặc DATABASE_ADMIN_URL cho pg.
  const db = new Client({
    host: '127.0.0.1', port: Number(url.port || 5432), user: 'saas_app', database,
    password: decodeURIComponent(url.password) || process.env.PGPASSWORD, connectionTimeoutMillis: 5000,
  });
  return { origin: portal.origin, db };
}

// Kiểm đường đi Portal → API → DB trước lần ghi đầu tiên. Tra lời mời ngẫu nhiên chỉ đọc
// (MembersService.findInvite). Phải thấy chính truy vấn vừa chạy trong DB quay, cùng role.
export async function checkTarget(origin, db) {
  const { rows: [start] } = await db.query('SELECT current_database() AS db, clock_timestamp()::text AS at');
  if (start.db !== database) throw new Error('Sai DB quay.');
  const response = await fetch(origin + '/api/auth/invite-preview', {
    method: 'POST', redirect: 'error', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ token: randomBytes(32).toString('base64url') }), signal: AbortSignal.timeout(60000),
  });
  const result = await db.query(`SELECT 1 FROM pg_stat_activity
    WHERE datname = current_database() AND usename = current_user AND pid <> pg_backend_pid()
      AND query_start >= $1 AND query = 'SELECT * FROM invite_by_token($1)'`, [start.at]);
  if (response.status !== 400 || (await response.json()).code !== 'INVALID_TOKEN' || !result.rowCount) {
    throw new Error('Không xác nhận được Portal đang dùng saas_video_dev. Kiểm tra API_URL và DATABASE_URL.');
  }
}

export async function verifyEmail(db, id, email) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.user_id', $1, true)", [id]);
    const result = await db.query(`UPDATE users SET email_verified_at = now()
      WHERE current_database() = 'saas_video_dev' AND id = $1 AND email = $2 AND email_verified_at IS NULL`, [id, email]);
    if (result.rowCount !== 1) throw new Error('Không tìm thấy đúng tài khoản vừa đăng ký trên DB quay.');
    await db.query("UPDATE account_tokens SET used_at = now() WHERE user_id = $1 AND kind = 'verify_email' AND used_at IS NULL", [id]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

// Con trỏ nằm trên cả hộp xác nhận showModal(). Gắn lại sau mỗi lần thay tài liệu.
function installCursor() {
  window.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = 'nextjs-portal { display: none }';
    document.head.append(style);
    const dot = document.createElement('div');
    dot.popover = 'manual';
    dot.style.cssText = 'position:fixed;inset:0 auto auto 0;margin:0;padding:0;border:0;pointer-events:none;overflow:visible;background:none;transform:translate(850px,470px)';
    dot.innerHTML = '<svg width="32" height="38" viewBox="0 0 32 38" style="filter:drop-shadow(0 2px 3px #0006)"><path d="M2 2 28 20 16 21 10 33Z" fill="#175cd3" stroke="white" stroke-width="2.5" stroke-linejoin="round"/></svg>';
    document.body.append(dot);
    window.moveCursor = async (x, y) => {
      if (dot.matches(':popover-open')) dot.hidePopover();
      dot.showPopover();
      const transform = 'translate(' + (x - 2) + 'px,' + (y - 2) + 'px)';
      await dot.animate([{ transform: dot.style.transform }, { transform }], { duration: 620, easing: 'ease-in-out' }).finished;
      dot.style.transform = transform;
    };
    document.addEventListener('pointerdown', () => {
      const ring = document.createElement('div');
      ring.style.cssText = 'position:absolute;left:-20px;top:-20px;width:44px;height:44px;border-radius:50%;border:4px solid #175cd3;background:#9fc4ff66';
      dot.prepend(ring);
      ring.animate([{ transform: 'scale(.25)' }, { transform: 'scale(1.45)', opacity: 0 }], 320).onfinish = () => ring.remove();
    }, true);
  }, { once: true });
}

async function record(page, db, origin, locale) {
  const t = await portalText(locale);
  const { shops, product } = typed[locale];
  const edit = (name) => t.content.list.editItem.replace('{name}', name);
  const tag = 'mai' + randomInt(100, 1000);
  const email = `${tag}@example.com`; // ngắn để đoạn điền form trôi nhanh
  const shop = shops[randomInt(shops.length)];
  const chapters = [];
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const nav = (name) => page.getByRole('navigation', { name: t.shell.menuNav }).getByRole('link', { name, exact: true });
  const field = (name) => page.locator(`form input[name="${name}"]`);
  function chapter(title, seconds) {
    console.log(title);
    chapters.push({ seconds, clips: [] });
  }
  // Chỉ giữ lúc con trỏ di chuyển, bấm, nhập chữ hoặc xem kết quả. Chờ Next, API, ảnh và DB ở ngoài clip.
  async function take(action) {
    const from = performance.now();
    await action();
    chapters.at(-1).clips.push([from, performance.now()]);
  }
  async function point(target) {
    await target.waitFor();
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error('Chưa thấy ' + target);
    await page.evaluate(({ x, y, width, height }) => window.moveCursor(x + width / 2, y + height / 2), box);
  }
  async function click(target, text, after = 225) {
    await target.click({ trial: true });
    await take(async () => {
      await point(target);
      await target.click({ noWaitAfter: true });
      if (text !== undefined) {
        await target.fill('');
        await target.pressSequentially(text, { delay: 82 });
      }
      await sleep(after); // giữ đủ vòng sáng sau cú bấm; chuyển trang thì cắt sớm để không lộ "Đang tải…"
    });
  }
  async function submit(target, path, method = 'POST', after = undefined) {
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === method && path.test(new URL(r.url()).pathname)).then((response) => {
        if (!response.ok()) throw new Error(`${path}: HTTP ${response.status()}`);
      }),
      click(target, undefined, after),
    ]);
  }

  await page.goto(origin + '/login?che-do=dang-ky', { waitUntil: 'domcontentloaded' });
  await field('shopName').waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  chapter('Đăng ký', 2.6);
  await click(field('name'), 'Mai Anh');
  await click(field('email'), email);
  await click(field('password'), randomBytes(7).toString('base64url') + '8a!');
  chapter('Tạo cửa hàng', 2.2);
  await click(field('shopName'), shop);
  await submit(button(t.auth.register), /\/api\/auth\/register$/, 'POST', 0);
  await page.waitForURL(origin + '/');
  // Hỏi lại phiên thay vì đọc phản hồi đăng ký: trang chuyển ngay nên trình duyệt đã bỏ nội dung phản hồi.
  const { user, merchants } = await page.evaluate(() => fetch('/api/proxy/auth/me', { cache: 'no-store' }).then((r) => r.json()));
  if (user.email !== email || merchants[0]?.name !== shop) throw new Error('Sai tài khoản hoặc cửa hàng.');
  await verifyEmail(db, user.id, email);
  // Đọc lại /auth/me để cả khung quản trị lẫn nút Xuất bản nhận trạng thái đã xác minh.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: t.overview.title, level: 1, exact: true }).waitFor();
  await take(() => point(page.locator('aside a[href="/"]').filter({ hasText: shop })));

  chapter('Chọn mẫu', 4.8);
  await click(nav(t.shell.nav.templates), undefined, 0);
  await click(page.getByRole('searchbox', { name: t.templates.search }), t.templates.catalog.fnb.name);
  // Thẻ có hai liên kết cùng nhãn. Chọn nút trong lớp phủ, không bấm mặt thẻ phía dưới.
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: t.templates.catalog.fnb.name }) });
  await card.hover();
  await click(card.locator('a[href="/kho-mau/fnb"]:not([tabindex="-1"])'), undefined, 0);
  await click(page.getByRole('checkbox', { name: t.templates.use.demo }));
  await submit(button(t.templates.use.submitSwitch), /\/draft\/template$/, 'POST', 0);
  await page.waitForURL(origin + '/builder');
  await expect(button(t.builder.bar.publish)).toBeEnabled({ timeout: 60000 });
  await page.evaluate(() => Promise.all([...document.images].filter((img) => img.loading !== 'lazy').map((img) => img.decode().catch(() => {}))));
  await take(() => point(page.getByRole('heading', { name: t.builder.title, exact: true, level: 1 })));

  chapter('Sửa nội dung', 4.6);
  await click(nav(t.shell.nav.product), undefined, 0);
  await click(button(edit('Cơm gà nướng mật ong')));
  await click(page.getByRole('textbox', { name: t.content.product.titleLabel }), product);
  await submit(button(t.common.saveButton, page.locator('form').filter({ has: page.getByRole('heading', { name: t.content.product.editLabel }) })), /\/content\/product\/[^/]+$/, 'PUT');
  await button(edit(product)).waitFor();
  await take(() => point(button(edit(product))));

  chapter('Xuất bản', 3.8);
  await click(nav(t.shell.nav.builder), undefined, 0);
  await click(button(t.builder.bar.publish));
  const confirm = page.getByRole('dialog', { name: t.builder.publish.title });
  await submit(button(t.builder.publish.confirm, confirm), /\/releases$/, 'POST', 0);
  const done = page.getByRole('dialog', { name: shop, exact: true });
  await expect(done).toContainText(t.builder.publish.done, { timeout: 15000 });
  // Mã QR và dòng "bản thử" chỉ đúng trên máy quay: làm mờ mã, ẩn dòng đó để người xem không quét nhầm.
  await done.evaluate((box, local) => {
    for (const el of box.querySelectorAll('svg, img, canvas')) if (el.getBoundingClientRect().width > 100) el.style.filter = 'blur(7px)';
    for (const el of box.querySelectorAll('p')) if (el.textContent.includes(local)) el.style.visibility = 'hidden';
  }, t.builder.phone.local);
  await take(async () => {
    await point(done.getByRole('link', { name: t.builder.publish.openWeb }));
    await sleep(1500);
  });
  return chapters;
}

const run = (args) => execFileSync(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args]);
function duration(file) {
  return Number(execFileSync('/opt/homebrew/bin/ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ], { encoding: 'utf8' }));
}

// Các mốc theo khung hình của bản xuất. Không để thời gian chờ biên dịch, mạng hay DB lọt vào phim.
export function render(input, chapters, ended, dir) {
  const zero = ended - duration(input) * 1000;
  const frame = (time) => Math.max(0, Math.round((time - zero) * fps / 1000));
  const graph = [];
  const steps = [];
  let frames = 0;
  chapters.forEach(({ clips, seconds }, i) => {
    steps.push(frames / fps);
    const count = Math.round(seconds * fps);
    frames += count;
    let kept = 0;
    const parts = clips.map(([start, stop], j) => {
      const a = frame(start), b = frame(stop);
      if (b <= a) throw new Error('Đoạn quay quá ngắn.');
      kept += b - a;
      graph.push(`[0:v]trim=start_frame=${a}:end_frame=${b},setpts=PTS-STARTPTS[c${i}_${j}]`);
      return `[c${i}_${j}]`;
    });
    graph.push(`${parts.join('')}concat=n=${parts.length}:v=1:a=0,setpts=PTS*${count}/${kept},` +
      `fps=${fps},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${count},setpts=PTS-STARTPTS[s${i}]`);
  });
  graph.push(steps.map((_, i) => `[s${i}]`).join('') + `concat=n=${steps.length}:v=1:a=0,format=yuv420p[out]`);
  const mp4 = join(dir, 'tao-cua-hang.mp4');
  const webm = join(dir, 'tao-cua-hang.webm');
  const png = join(dir, 'poster.png');
  run(['-i', input, '-filter_complex', graph.join(';'), '-map', '[out]', '-an',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', mp4]);
  run(['-i', mp4, '-an', '-c:v', 'libvpx-vp9', '-crf', '29', '-b:v', '0', '-row-mt', '1', '-cpu-used', '3', webm]);
  for (const file of [mp4, webm]) {
    if (Math.abs(duration(file) - frames / fps) > 1 / fps) throw new Error('Độ dài bản xuất lệch mốc.');
  }
  // Khung trình dựng ngay sau khi áp mẫu. ffmpeg Homebrew ở máy này không có encoder libwebp.
  run(['-ss', String(steps[3] - 0.24), '-i', mp4, '-frames:v', '1', png]);
  execFileSync('/opt/homebrew/bin/cwebp', ['-quiet', '-q', '90', png, '-o', join(dir, 'tao-cua-hang.webp')]);
  return steps;
}

async function film(browser, db, origin, locale) {
  const dir = await mkdtemp(join(tmpdir(), 's562-'));
  try {
    const context = await browser.newContext({
      viewport: size, locale: locale === 'vi' ? 'vi-VN' : locale === 'en' ? 'en-US' : locale, timezoneId: 'Asia/Ho_Chi_Minh',
      recordVideo: { dir, size }, serviceWorkers: 'block',
    });
    context.setDefaultTimeout(60000);
    await context.addCookies([{ name: 'portal.locale', value: locale, url: origin }]);
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin || (url.origin === 'http://localhost:4562' && route.request().resourceType() === 'image')) {
        return route.continue();
      }
      return route.abort();
    });
    await context.addInitScript(installCursor);
    const page = await context.newPage();
    const movie = page.video();
    const chapters = await record(page, db, origin, locale);
    // Playwright giữ khung cuối ít nhất một giây. Chờ ngoài các đoạn dùng để đồng bộ đồng hồ với thời lượng file.
    await sleep(1200);
    const ended = performance.now();
    await context.close();
    const steps = render(await movie.path(), chapters, ended, dir);
    const dest = join(web, 'public/video');
    await mkdir(dest, { recursive: true });
    for (const ext of ['mp4', 'webm', 'webp']) await rename(join(dir, 'tao-cua-hang.' + ext), join(dest, `${movieName(locale)}.${ext}`));
    console.log(`Đã xuất video và poster (${locale}). Mốc (giây):`, steps);
    return steps;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function main() {
  const { origin, db } = localConfig();
  if (locales.some((l) => !typed[l])) throw new Error('VIDEO_LOCALES chỉ nhận vi, en, zh-CN.');
  let browser;
  try {
    await db.connect();
    await checkTarget(origin, db);
    browser = await chromium.launch();
    let steps;
    for (const locale of locales) steps = await film(browser, db, origin, locale);
    // Độ dài từng chương cố định trong record(), nên các ngôn ngữ dùng chung một bộ mốc.
    const source = join(web, 'content/video-steps.ts');
    const code = await readFile(source, 'utf8');
    const pattern = /^const starts = \[[\d., ]+\];$/m;
    if (!pattern.test(code)) throw new Error('Không tìm thấy const starts trong video-steps.ts');
    const next = code.replace(pattern, `const starts = [${steps.join(', ')}];`);
    if (next !== code) await writeFile(source, next);
  } finally {
    await browser?.close();
    await db.end();
  }
}

if (import.meta.main) await main();
