import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { PlanRemindersService, reminderMessage } from '../src/alerts/plan-reminders.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_DB_ADMIN_URL, TEST_PLATFORM_SMTP, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop, NoVerifyMailSender } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

const DAY = 86_400_000;

describe('Thư nhắc gia hạn gói', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let reminders: PlanRemindersService;
  const mailer = new NoVerifyMailSender();
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ mailer, platformSmtp: true, alertClock: clock });
    http = request(app.getHttpServer());
    reminders = app.get(PlanRemindersService);
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
  });

  const expireAt = (s: Shop, at: Date | null) => admin('UPDATE merchants SET plan_expires_at = $2 WHERE id = $1', [s.merchantId, at]);
  const subjects = () => mailer.sent.map((m) => m.message.subject);

  it('gửi đúng mốc 7 ngày, 1 ngày, hết hạn; mỗi mốc một lần; qua SMTP nền tảng tới email OWNER', async () => {
    const s = await registerShop(http, 'Luna Spa');
    const exp = new Date(clock.now().getTime() + 10 * DAY);
    await expireAt(s, exp);
    expect(await reminders.run()).toBe(0); // còn 10 ngày: chưa nhắc

    clock.advance(4 * DAY); // còn 6 ngày
    expect(await reminders.run()).toBe(1);
    expect(await reminders.run()).toBe(0);
    const first = mailer.sent[0]!;
    expect(first.config).toEqual(TEST_PLATFORM_SMTP);
    expect(first.message.to).toEqual([s.email]);
    expect(first.message.subject).toBe(`[Luna Spa] Gói Miễn phí sắp hết hạn (${new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(exp)})`);
    expect(first.message.text).toContain('http://portal.test/addons');

    clock.advance(5.5 * DAY); // còn 12 giờ
    expect(await reminders.run()).toBe(1);
    clock.advance(1 * DAY); // đã hết hạn
    expect(await reminders.run()).toBe(1);
    expect(await reminders.run()).toBe(0);
    expect(subjects().map((t) => t.split('] ')[1]!.split(' (')[0])).toEqual(['Gói Miễn phí sắp hết hạn', 'Gói Miễn phí hết hạn ngày mai', 'Gói Miễn phí đã hết hạn, chỉnh sửa đang bị khóa']);
  });

  it('gửi tới mọi OWNER, không gửi ADMIN/STAFF; shop không hạn hoặc bị tạm ngưng thì không gửi', async () => {
    const s = await registerShop(http, 'A');
    const owner2 = await registerShop(http);
    const staff = await registerShop(http);
    await addMember(s.merchantId, owner2.userId, 'OWNER');
    await addMember(s.merchantId, staff.userId, 'STAFF');
    await expireAt(s, new Date(clock.now().getTime() + 3 * DAY));
    const noExpiry = await registerShop(http, 'B');
    const suspended = await registerShop(http, 'C');
    await expireAt(suspended, new Date(clock.now().getTime() + 3 * DAY));
    await admin(`UPDATE merchants SET status = 'suspended' WHERE id = $1`, [suspended.merchantId]);

    expect(await reminders.run()).toBe(1);
    expect([...mailer.sent[0]!.message.to].sort()).toEqual([s.email, owner2.email].sort());
    expect(JSON.stringify(mailer.sent)).not.toContain(staff.email);
    expect(JSON.stringify(mailer.sent)).not.toContain(noExpiry.email);
  });

  it('gia hạn thì mốc cũ bị bỏ, hạn mới có vòng nhắc mới; tác vụ tắt lâu thì chỉ gửi mốc mới nhất', async () => {
    const s = await registerShop(http, 'Luna');
    await expireAt(s, new Date(clock.now().getTime() + 5 * DAY));
    // Xếp hàng nhưng chưa gửi (giả lập gia hạn trước khi kịp gửi).
    await admin('SELECT enqueue_plan_reminders($1)', [clock.now()]);
    await expireAt(s, new Date(clock.now().getTime() + 6 * DAY));
    expect(await reminders.run()).toBe(1); // mốc 7 ngày của hạn mới; mốc của hạn cũ bỏ qua
    const rows = (await admin('SELECT kind, processed_at IS NOT NULL AS done, last_error FROM plan_reminders ORDER BY expires_at')).rows;
    expect(rows).toEqual([
      { kind: '7d', done: true, last_error: 'Bỏ qua: hạn gói đã đổi.' },
      { kind: '7d', done: true, last_error: null },
    ]);

    const t = await registerShop(http, 'Tắt lâu');
    await expireAt(t, new Date(clock.now().getTime() + 2 * DAY));
    await admin('SELECT enqueue_plan_reminders($1)', [clock.now()]); // mốc 7 ngày nằm chờ
    clock.advance(1.5 * DAY);
    mailer.sent.length = 0;
    expect(await reminders.run()).toBeGreaterThanOrEqual(1);
    expect(subjects().filter((x) => x.startsWith('[Tắt lâu]'))).toEqual([expect.stringContaining('hết hạn ngày mai')]);
  });

  it('gửi lỗi thì thử lại giãn dần; không cấu hình SMTP nền tảng thì không xếp hàng', async () => {
    const s = await registerShop(http, 'Lỗi');
    await expireAt(s, new Date(clock.now().getTime() + 3 * DAY));
    mailer.failWith = 'Máy chủ từ chối.';
    expect(await reminders.run()).toBe(0);
    expect(await reminders.run()).toBe(0); // chưa tới giờ thử lại
    mailer.failWith = null;
    clock.advance(2 * 60_000);
    expect(await reminders.run()).toBe(1);

    const off = await createTestApp({ mailer, alertClock: clock });
    try {
      await registerShop(request(off.getHttpServer()), 'Không SMTP').then((x) => expireAt(x, new Date(clock.now().getTime() + 3 * DAY)));
      const before = Number((await admin('SELECT count(*) FROM plan_reminders')).rows[0].count);
      expect(await off.get(PlanRemindersService).run()).toBe(0);
      expect(Number((await admin('SELECT count(*) FROM plan_reminders')).rows[0].count)).toBe(before);
    } finally {
      await off.close();
    }
  });

  it('chéo tenant: role ứng dụng không đọc được hàng đợi khi chưa đặt shop, không tự xếp hay xóa thư', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await expireAt(a, new Date(clock.now().getTime() + 3 * DAY));
    await expireAt(b, new Date(clock.now().getTime() + 3 * DAY));
    await admin('SELECT enqueue_plan_reminders($1)', [clock.now()]);
    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT 1 FROM plan_reminders')).rowCount).toBe(0);
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [a.merchantId]);
      expect((await c.query('SELECT merchant_id FROM plan_reminders')).rows.map((r) => r.merchant_id)).toEqual([a.merchantId]);
      await expect(c.query(`INSERT INTO plan_reminders (merchant_id, expires_at, kind, created_at) VALUES ($1, now(), '1d', now())`, [a.merchantId])).rejects.toThrow(/permission denied/);
      await c.query('ROLLBACK');
      await expect(c.query('DELETE FROM plan_reminders')).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
    expect(await reminders.run()).toBe(2);
    expect(mailer.sent.map((m) => [m.message.to[0], m.message.subject.startsWith('[A]') ? 'A' : 'B']).sort()).toEqual([[a.email, 'A'], [b.email, 'B']].sort());
  });

  it('hạn lưu tới micro giây (đặt bằng SQL): gửi xong được đánh dấu, không gửi lại sau thời gian giữ', async () => {
    const s = await registerShop(http, 'Micro');
    await admin(`UPDATE merchants SET plan_expires_at = $2::timestamptz + interval '3 days 0.123456 seconds' WHERE id = $1`, [s.merchantId, clock.now()]);
    expect(await reminders.run()).toBe(1);
    expect((await admin('SELECT processed_at IS NOT NULL AS done, last_error FROM plan_reminders')).rows).toEqual([{ done: true, last_error: null }]);
    clock.advance(10 * 60_000);
    expect(await reminders.run()).toBe(0);
    expect(mailer.sent).toHaveLength(1);
  });

  it('nội dung thư không có dữ liệu khách, nói rõ app khách vẫn chạy', () => {
    const m = reminderMessage('expired', 'Luna', 'Pro', new Date('2026-12-01T00:00:00Z'), null);
    expect(m.text).toContain('vẫn hoạt động');
    expect(m.text).not.toContain('http');
  });
});
