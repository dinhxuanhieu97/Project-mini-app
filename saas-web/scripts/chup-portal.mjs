// Chụp các màn Portal cho khu Tính năng, mỗi ngôn ngữ một bộ (VIDEO_LOCALES). Chạy qua quay-local.sh (DB thử riêng).
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { checkTarget, localConfig, locales, portalText, verifyEmail } from './quay-video.mjs';

const shots = resolve(import.meta.dirname, '../public/shots');
const api = 'http://localhost:4562';
const minutes = (n) => new Date(Date.now() - n * 60000);
/** Giờ Việt Nam, dạng SePay gửi. */
const vnTime = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');

const { origin, db } = localConfig();

async function shootShop(browser, locale, slug) {
  const t = await portalText(locale);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'Asia/Ho_Chi_Minh' });
  await context.addCookies([{ name: 'portal.locale', value: locale, url: origin }]);
  const page = await context.newPage();
  // Chờ lượt hỏi phiên của trang đăng nhập xong: câu trả lời 401 về muộn sẽ xóa phiên vừa tạo.
  await page.goto(origin + '/login', { waitUntil: 'networkidle' });
  const call = (url, method, json, merchantId) => page.evaluate(async (r) => {
    const res = await fetch(r.url, { method: r.method, headers: { ...(r.json && { 'content-type': 'application/json' }), ...(r.merchantId && { 'x-merchant-id': r.merchantId }) }, body: r.json && JSON.stringify(r.json) });
    const text = await res.text();
    if (!res.ok) throw new Error(`${r.method} ${r.url}: ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : undefined;
  }, { url, method, json, merchantId });

  const password = randomBytes(12).toString('base64url') + '8a!';
  const email = `chup.${randomBytes(4).toString('hex')}@example.com`;
  await call('/api/auth/register', 'POST', { name: 'Mai Anh', email, password, shopName: t.templates.catalog[slug].name });
  const { user, merchants } = await call('/api/proxy/auth/me', 'GET');
  const shop = merchants[0].id;
  await verifyEmail(db, user.id, email);
  const manage = (path, method = 'GET', json) => call('/api/proxy/manage/' + path, method, json, shop);

  const app = merchants[0].appId ?? (await manage('apps'))[0].id;
  let draft = await manage(`apps/${app}/draft`);
  await manage(`apps/${app}/draft/template`, 'POST', { revision: draft.revision, templateSlug: slug, clearOld: false, importSample: true });
  draft = await manage(`apps/${app}/draft`);
  await manage(`apps/${app}/releases`, 'POST', { revision: draft.revision, replaceOtherShop: false });

  const file = (name) => join(shots, `${name}-wide${locale === 'vi' ? '' : `-${locale}`}.jpg`);
  async function shoot(path, title, name, seen) {
    await page.goto(origin + path);
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
    await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
    await page.getByText(seen).first().waitFor();
    await page.waitForTimeout(1200); // chờ ảnh và phông
    await page.screenshot({ path: file(name), type: 'jpeg', quality: 88 });
  }

  if (slug === 'spa') {
    await manage('bookings/settings', 'PUT', { enabled: true, openDays: [0, 1, 2, 3, 4, 5, 6], openTime: '08:00', closeTime: '20:00', stepMinutes: 30,
      leadMinutes: 0, maxDaysAhead: 30, capacity: 1, reminderMinutes: 0, staff: [{ name: 'Lan', active: true }, { name: 'Hương', active: true }] });
    const services = await manage('content/service');
    const all = Array.isArray(services) ? services : services.items;
    const tomorrow = vnTime(minutes(-24 * 60)).slice(0, 10);
    for (const [k, [name, time]] of [['Nguyễn Thu Hà', '09:30'], ['Trần Minh Anh', '11:00'], ['Lê Hoàng Nam', '14:00']].entries()) {
      await manage('bookings', 'POST', { clientRef: randomUUID(), serviceId: all[k].id, date: tomorrow, time, customer: { name } });
    }
    await shoot('/bookings', t.bookings.title, 'bookings', 'Nguyễn Thu Hà');
    await shoot('/builder', t.builder.title, 'builder', t.builder.bar.publish);
    return context.close();
  }

  // Tên, số điện thoại, số tài khoản đều là giả.
  const account = '0123456789';
  const { webhookKey } = await manage('payments/account', 'PUT', { bankCode: 'VCB', accountNumber: account, vaNumber: '', accountName: 'TRAN MAI ANH', password });
  const products = await manage('content/product');
  const list = Array.isArray(products) ? products : products.items;
  const dish = (name) => {
    const found = list.find((p) => p.title.startsWith(name));
    if (!found) throw new Error('Mẫu không còn món ' + name + ': ' + list.map((p) => p.title));
    return found.id;
  };
  const post = async (path, json, headers = {}) => {
    const res = await fetch(api + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(json) });
    const body = await res.json();
    if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(body)}`);
    return body;
  };
  // Đặt từ cũ đến mới: đơn mới nhất nằm trên cùng.
  const orders = [
    { ago: 96, name: 'Phạm Thu Trang', items: [['Nem rán', 2], ['Trà đào', 2]], pay: 'bank', address: '18 Lê Lợi, Quận 1, TP.HCM', steps: ['confirmed', 'shipping', 'done'] },
    { ago: 41, name: 'Lê Hoàng Nam', items: [['Bún bò', 2]], pay: 'bank', address: '25 Nguyễn Trãi, Quận 5, TP.HCM', steps: ['confirmed', 'shipping'] },
    { ago: 17, name: 'Trần Minh Anh', items: [['Cơm gà', 1], ['Nem rán', 1]], pay: 'cod', address: '7 Pasteur, Quận 3, TP.HCM', steps: ['confirmed'] },
    { ago: 6, name: 'Nguyễn Thu Hà', items: [['Cơm gà', 2], ['Trà đào', 2]], pay: 'bank', address: '42 Hai Bà Trưng, Quận 1, TP.HCM', steps: [] },
  ];
  let n = 0;
  for (const o of orders) {
    n += 1;
    const items = o.items.map(([name, quantity]) => ({ productId: dish(name), quantity }));
    const query = `?merchantId=${shop}`;
    const { total } = await post('/v1/public/orders/quote' + query, { items, fulfillment: 'delivery' });
    const receipt = await post('/v1/public/orders' + query, {
      clientRef: randomUUID(), items, fulfillment: 'delivery', expectedTotal: total, paymentMethod: o.pay,
      customer: { name: o.name, phone: `090000000${n}`, address: o.address },
    });
    const { items: all } = await manage('orders');
    const { id } = all.find((x) => x.code === receipt.code);
    if (o.pay === 'bank') {
      await post('/v1/public/webhooks/sepay' + query, {
        id: 1000 + n, gateway: 'Vietcombank', transactionDate: vnTime(minutes(o.ago - 2)), accountNumber: account, subAccount: '', code: null,
        content: `${o.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toUpperCase()} chuyen tien ${receipt.code}`,
        transferType: 'in', transferAmount: receipt.total, accumulated: 0, referenceCode: '', description: '',
      }, { authorization: `Apikey ${webhookKey}` });
    }
    for (const status of o.steps) await manage(`orders/${id}/status`, 'PUT', { status });
    // Đơn đặt liền nhau nên cùng một phút. Giãn giờ bằng quyền quản trị của cụm DB thử (socket riêng), API không sửa được giờ đặt.
    execFileSync('/opt/homebrew/opt/postgresql@16/bin/psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', process.env.VIDEO_DB_SOCKET, '-p', '5562', '-U', 'postgres', '-d', 'saas_video_dev',
      '-c', `UPDATE orders SET created_at = now() - interval '${o.ago} minutes' WHERE code = '${receipt.code}'`]);
  }

  await shoot('/orders', t.orders.title, 'orders', 'Nguyễn Thu Hà');
  await shoot('/payments', t.payments.title, 'payments', 'NGUYEN THU HA');
  await shoot('/content/product', t.content.product.title, 'products', 'Trà đào');
  await context.close();
}

let browser;
try {
  await db.connect();
  await checkTarget(origin, db);
  browser = await chromium.launch();
  for (const locale of locales) for (const slug of ['fnb', 'spa']) await shootShop(browser, locale, slug);
  console.log('Đã chụp ảnh khu Tính năng vào public/shots:', locales.join(', '));
} finally {
  await browser?.close();
  await db.end();
}
