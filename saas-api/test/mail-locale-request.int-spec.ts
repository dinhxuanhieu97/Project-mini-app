import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { AccountService } from '../src/auth/account.service';
import { MAIL } from '../src/common/mail-text';
import { operator, enableOtp } from './platform-fixture';
import { adminSql, createTestApp, registerShop, resetDb } from './helpers';

/** S547: thư gửi cho chính người đang thao tác theo ngôn ngữ trình duyệt của họ; thư người khác bấm gửi theo tài khoản. */
describe('S547 — ngôn ngữ thư', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const mailer = new CapturingMailSender();
  const subject = () => mailer.sent.at(-1)!.message.subject;
  const idle = () => app.get(AccountService).idle();
  beforeAll(async () => {
    app = await createTestApp({ platformSmtp: true, mailer });
    http = request(app.getHttpServer());
  }, 30000);
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
  });
  const account = async (locale: string) => {
    const s = await registerShop(http);
    await idle();
    await adminSql('UPDATE users SET locale=$2 WHERE id=$1', [s.userId, locale]);
    return s;
  };

  it('quên mật khẩu theo trình duyệt, không theo ngôn ngữ lưu trong tài khoản', async () => {
    const s = await account('zh-CN');
    for (const locale of ['vi', 'en'] as const) {
      await http.post('/v1/auth/password/forgot').set('x-locale', locale).send({ email: s.email }).expect(202);
      await idle();
      expect(subject()).toBe(MAIL[locale].reset('', 30).subject);
    }
  });

  it('bật 2 lớp theo trình duyệt; không gửi được ngôn ngữ thì theo tài khoản', async () => {
    const vi = await account('zh-CN');
    await enableOtp(http, { ...vi, h: { ...vi.h, 'x-locale': 'vi' } });
    expect(subject()).toBe(MAIL.vi.twoFactorOn.subject);
    const zh = await account('zh-CN');
    await enableOtp(http, zh);
    expect(subject()).toBe(MAIL['zh-CN'].twoFactorOn.subject);
  });

  it('đội hỗ trợ bấm gửi: theo tài khoản của khách, không theo trình duyệt của người trong đội', async () => {
    const a = await operator(http);
    const s = await account('zh-CN');
    await http
      .post('/v1/platform/users/' + s.userId + '/send-password-reset')
      .set({ ...a.h, 'x-locale': 'en' })
      .send({ reason: 'x' })
      .expect(200);
    expect(subject()).toBe(MAIL['zh-CN'].reset('', 30).subject);
  });
});
