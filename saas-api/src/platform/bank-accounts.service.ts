import { Inject, Injectable, Logger } from '@nestjs/common';
import { PaymentAccountInput } from '@saas/schema';
import { z } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { OtpInput, parse } from '../auth/two-factor.service';
import { badRequest, notFound } from '../common/errors';
import type { UserLocale } from '../common/mail-text';
import type { MediaOptions } from '../content/media.service';
import { DbService } from '../db/db.service';
import { createHash } from 'node:crypto';
import { autoCheck, SepayAccess } from '../payments/sepay-access';
import { hashWebhookKey } from '../payments/sepay';
import { ALERT_OPTIONS, MEDIA_OPTIONS, WALLET_OPTIONS } from '../tokens';
import type { WalletOptions } from '../wallet/wallet.service';
import { PlatformAccessService } from './platform-access.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

type PlatformSepayStatus = {
  state: 'waiting' | 'ok' | 'error';
  at?: string;
  error?: 'NEED_NEW_KEY' | 'BAD_KEY' | 'BAD_DATA' | 'OTHER_ACCOUNT' | 'OLD_KEY';
};

const Confirmation = z.object({
  password: z.string().min(1).max(128),
  otp: OtpInput,
  reason: z.string().trim().min(1).max(300),
}).strict();
const Save = PaymentAccountInput.extend({
  ...Confirmation.shape,
  currentId: z.union([z.literal('env'), z.string().uuid()]).nullable().optional(),
  webhookKey: z.string().trim().max(512).regex(/^[!-~]*$/).optional(),
});
type Action = 'add' | 'edit' | 'disable';

const notices = {
  vi: { subject: 'Thay đổi tài khoản nhận tiền nạp Credit', add: 'đã thêm tài khoản', edit: 'đã sửa tài khoản', disable: 'đã ngừng nhận tiền', check: 'Nếu không nhận ra thao tác này, hãy kiểm tra ngay nhật ký quản trị.' },
  en: { subject: 'Credit top-up bank account changed', add: 'added an account', edit: 'edited an account', disable: 'disabled top-ups', check: 'If you do not recognize this change, check the admin audit log immediately.' },
  'zh-CN': { subject: 'Credit 充值收款账户已变更', add: '添加了账户', edit: '修改了账户', disable: '停用了充值', check: '如果您不认识此操作，请立即检查管理审计日志。' },
};

function bankError(e: { code?: string }): never {
  if (e.code === '42501') throw forbidden();
  if (e.code === 'P0002') throw notFound('Tài khoản đã thay đổi. Vui lòng tải lại trang.');
  if (e.code === '22023') throw badRequest('Nhập khóa SePay');
  throw e;
}

@Injectable()
export class BankAccountsService {
  private readonly log = new Logger(BankAccountsService.name);

  constructor(
    private readonly sepay: SepayAccess,
    private readonly db: DbService,
    private readonly access: PlatformAccessService,
    @Inject(WALLET_OPTIONS) private readonly wallet: WalletOptions,
    @Inject(MEDIA_OPTIONS) private readonly media: MediaOptions,
    @Inject(ALERT_OPTIONS) private readonly alerts: AlertOptions,
  ) {}

  private envAccount() {
    const a = this.wallet.account;
    return a ? { bankCode: a.bankCode, accountNumber: a.accountNumber, accountName: a.accountName, vaNumber: a.vaNumber ?? null } : null;
  }

  list(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const { rows } = await c.query('SELECT * FROM platform_banks()');
      const env = this.envAccount();
      const items = rows.length || !env ? rows : [{ id: 'env', ...env, disabledAt: null }];
      const webhookUrl = this.media.publicBaseUrl.replace(/\/+$/, '') + '/v1/public/webhooks/sepay-platform';
      const { pendingOrders, sepay } = (await c.query<{ pendingOrders: number; sepay: PlatformSepayStatus }>(
        'SELECT platform_pending_orders() AS "pendingOrders", platform_read_sepay() AS sepay',
      )).rows[0]!;
      const check = (await c.query('SELECT platform_sepay_api_status() AS status')).rows[0].status;
      const hmacReady = rows.length ? (await c.query(
        'SELECT EXISTS (SELECT FROM wallet_webhook_keys() WHERE NOT retired) AS ready',
      )).rows[0].ready : !!env;
      return { hmacReady, serverIps: this.sepay.serverIps, autoCheck: autoCheck(check), pendingOrders, items, webhookUrl, sepay: items.some((item) => !item.disabledAt) ? sepay : { state: 'waiting' as const } };
    }).catch(bankError);
  }

  sepayApi(a: PlatformContext, body: unknown, enable: boolean) {
    const input = parse(Confirmation.omit({ reason: true }).extend({ token: z.string().optional() }), body);
    return this.access.confirmed(a, input, async () => {
      const current = (await this.list(a)).items.find(item => !item.disabledAt);
      if (enable && !current) throw notFound('Chưa cài tài khoản nhận tiền');
      const token = enable ? await this.sepay.verify(input.token, current.accountNumber) : null;
      return this.db.withPlatform(a.userId, a.ip, async c => {
        await c.query('SELECT pg_advisory_xact_lock(590,1)');
        const banks = (await c.query('SELECT * FROM platform_banks()')).rows;
        const id = banks.length ? banks.find(b => !b.disabledAt)?.id : 'env';
        if (enable && id !== current.id) throw notFound('Tài khoản đã thay đổi. Vui lòng tải lại trang.');
        await c.query('SELECT platform_change_sepay_api($1,$2,$3)', [
          token && this.sepay.box.seal(token), token && createHash('sha256').update('sepay-api:v1:' + token).digest('hex'), this.sepay.api.now(),
        ]);
        return { ok: true };
      }).catch(bankError);
    }, { requireOtp: true });
  }

  async change(a: PlatformContext, action: Action, id: string | null, body: unknown) {
    const data = action === 'disable' ? null : parse(Save, body);
    const input = data ?? parse(Confirmation, body);
    const key = data?.webhookKey;
    if (action === 'add') {
      if (!key) throw badRequest('Nhập khóa SePay');
      if (data?.currentId === undefined) throw notFound('Tài khoản đã thay đổi. Vui lòng tải lại trang.');
      id = data.currentId;
    }
    const account = data && {
      bankCode: data.bankCode, accountNumber: data.accountNumber, accountName: data.accountName, vaNumber: data.vaNumber || null,
    };
    // Tránh ghi nhầm khóa mới vào lý do hoặc một trường công khai.
    if (key && [input.reason, ...Object.values(account ?? {})].some((v) => v?.includes(key))) throw badRequest('Dữ liệu không hợp lệ');
    const hash = key ? hashWebhookKey(key) : null;
    const { owners, accountId } = await this.access.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        const env = this.wallet.account;
        await c.query('SELECT platform_change_bank($1,$2,$3,$4,$5,$6,true,$7)', [
          action, id, account, hash, input.reason,
          env && { ...this.envAccount(), keyHash: env.webhookKeyHash, sealed: this.sepay.webhookBox.seal(env.webhookKey) },
          key ? this.sepay.webhookBox.seal(key) : null,
        ]);
        const accountId = (await c.query('SELECT id FROM platform_banks() WHERE "disabledAt" IS NULL')).rows[0]?.id;
        const owners = (await c.query<{ id: string; email: string; locale: UserLocale }>(
          "SELECT u.id,u.email,u.locale FROM platform_admins p JOIN users u ON u.id=p.user_id WHERE p.role='SUPER'",
        )).rows;
        return { owners, accountId };
      }).catch(bankError), { requireOtp: true });

    // Gửi riêng từng người sau COMMIT. Không đưa nội dung biểu mẫu hay lỗi SMTP vào log.
    const smtp = this.alerts.platformSmtp;
    const actor = owners.find((o) => o.id === a.userId)?.email ?? a.userId;
    const sent = await Promise.allSettled(owners.map(async ({ email, locale }) => {
      if (!smtp) throw new Error('SMTP unavailable');
      const t = notices[locale] ?? notices.vi;
      await this.alerts.mailer.send(smtp, { to: [email], subject: t.subject, text: `${actor} ${t[action]}.\n${t.check}` });
    }));
    const notified = sent.length > 0 && sent.every((r) => r.status === 'fulfilled');
    if (!notified) this.log.warn('Chưa gửi được đầy đủ thư báo thay đổi tài khoản nạp Credit');
    return { ok: true, notified, accountId };
  }
}
