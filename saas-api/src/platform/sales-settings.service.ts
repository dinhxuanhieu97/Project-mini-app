import { HttpStatus, Injectable } from '@nestjs/common';
import type { SalesInfo, SalesSettings } from '@saas/schema';
import { z } from 'zod';
import { OtpInput, parse } from '../auth/two-factor.service';
import { ApiError, badRequest } from '../common/errors';
import { DbService } from '../db/db.service';
import { Confirmation, PlatformAccessService } from './platform-access.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

const Change = Confirmation.extend({ version: z.int32().positive(), otp: OtpInput });
const Amount = z.int().min(1).max(1_000_000);
const Item = z.strictObject({ key: z.string().min(1).max(41), priceCredit: Amount });
const Contact = z.string().trim().max(255).transform((s) => /^\+?\d[\d .-]*\d$/.test(s) ? s.replace(/[ .-]/g, '') : s);
const Forms = {
  support: Change.extend({
    hotline: Contact.refine((s) => !s || /^((0|\+84)([35789]\d{8}|2\d{9})|1[89]00\d{4}(\d{2})?)$/.test(s),
      'Nhập số điện thoại Việt Nam hoặc số tổng đài bắt đầu bằng 1900 hay 1800.'),
    zalo: Contact.refine((s) => !s || /^((0|\+84)[35789]\d{8}|https:\/\/(oa\.)?zalo\.me\/[a-zA-Z0-9][a-zA-Z0-9._/-]*)$/.test(s),
      'Nhập số di động Việt Nam hoặc đường dẫn bắt đầu bằng https://zalo.me/ hay https://oa.zalo.me/.'),
    email: z.string().trim().max(254).refine((s) => !s || z.email().safeParse(s).success, 'Nhập địa chỉ email đầy đủ, ví dụ hotro@example.com.'),
  }),
  features: Change.extend({
    discount24: z.int().min(0).max(50),
    items: z.array(Item.extend({ visible: z.boolean() })).min(1),
  }),
  addons: Change.extend({ items: z.array(Item.extend({ active: z.boolean() })).min(1) }),
  'free-plan': Change.extend({
    products: Amount.min(10, 'Cần ít nhất 10 sản phẩm để dùng được mọi mẫu trong Kho mẫu.'),
    branches: Amount,
    storageMb: Amount.min(2, 'Cần ít nhất 2 MB để lưu đủ ảnh trong Kho mẫu.'),
    each: Amount.min(10, 'Cần ít nhất 10 mục mỗi loại để dùng được mọi mẫu trong Kho mẫu.'),
  }),
};
type Group = keyof typeof Forms;

function salesError(e: { code?: string }): never {
  if (e.code === '42501') throw forbidden();
  if (e.code === 'SS001') throw new ApiError(HttpStatus.CONFLICT, 'SETTINGS_CHANGED', 'Cài đặt đã thay đổi. Hãy tải lại trang rồi sửa lại.');
  if (e.code === '22023' || e.code === '23514') throw badRequest('Hãy kiểm tra lại thông tin đã nhập và bỏ các mục trùng nhau.');
  throw e;
}

@Injectable()
export class SalesSettingsService {
  constructor(private readonly db: DbService, private readonly access: PlatformAccessService) {}

  async publicInfo(): Promise<SalesInfo> {
    return (await this.db.pool.query('SELECT public_sales_info() AS info')).rows[0].info;
  }

  read(a: PlatformContext): Promise<SalesSettings> {
    return this.db.withPlatform(a.userId, a.ip, async (c) =>
      (await c.query('SELECT platform_sales_settings() AS settings')).rows[0].settings,
    ).catch(salesError);
  }

  save(a: PlatformContext, group: Group, body: unknown): Promise<SalesSettings> {
    const { password, otp, reason, version, ...data } = parse<z.infer<typeof Forms[Group]>>(Forms[group], body);
    return this.access.confirmed(a, { password, otp }, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) =>
        (await c.query('SELECT platform_set_sales_settings($1,$2,$3,$4) AS settings', [group, version, data, reason])).rows[0].settings,
      ).catch(salesError), { requireOtp: true });
  }
}
