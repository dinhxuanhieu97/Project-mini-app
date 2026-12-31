import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../auth/two-factor.service';
import { ApiError, badRequest, notFound } from '../common/errors';
import { readPaging } from '../common/paging';
import { DbService } from '../db/db.service';
import { Confirmation, PlatformAccessService } from './platform-access.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

const Amount = z.int().min(0).max(1_000_000);
const Limits = Confirmation.extend({ once: Amount, day: Amount, seenOnce: Amount, seenDay: Amount });
const Adjustment = Confirmation.extend({
  clientRef: z.uuid(),
  delta: z.int32(),
  category: z.enum(['COMPENSATION', 'PROMOTION', 'CORRECTION', 'OTHER']),
  note: z.string().trim().min(1).max(200),
});

function creditError(e: { code?: string; detail?: string }): never {
  if (e.code === '42501') throw forbidden();
  if (e.code === 'P0002') throw notFound('Không tìm thấy cửa hàng');
  if (e.code === 'CR001') throw new ApiError(HttpStatus.CONFLICT, 'INSUFFICIENT_CREDIT', 'Ví không đủ Credit. Hãy giảm số Credit cần trừ.');
  if (e.code === 'CR002') throw new ApiError(HttpStatus.CONFLICT, 'CREDIT_LIMITS_CHANGED', 'Hạn mức đã thay đổi. Hãy tải lại trang.');
  if (e.code === 'CR003') throw new ApiError(HttpStatus.CONFLICT, 'CREDIT_REF_CONFLICT', 'Yêu cầu này đã được ghi với nội dung khác. Hãy kiểm tra lịch sử Credit.');
  if (e.code === 'CR004') throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'CREDIT_ONCE_LIMIT', 'Vượt hạn mức mỗi lần. Hãy giảm số Credit hoặc nhờ Chủ nền tảng.');
  if (e.code === 'CR005') {
    const remaining = Number(e.detail);
    throw new HttpException({
      code: 'CREDIT_DAY_LIMIT', remaining,
      message: `Vượt hạn mức ngày. Hôm nay bạn còn được điều chỉnh ${remaining.toLocaleString('vi-VN')} Credit.`,
    }, HttpStatus.UNPROCESSABLE_ENTITY);
  }
  throw e;
}

@Injectable()
export class PlatformCreditService {
  constructor(private readonly db: DbService, private readonly access: PlatformAccessService) {}

  limits(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const row = (await c.query('SELECT * FROM platform_credit_limits()')).rows[0];
      return { ...row, usedToday: Number(row.usedToday) };
    }).catch(creditError);
  }

  setLimits(a: PlatformContext, body: unknown) {
    const input = parse(Limits, body);
    if (input.once > input.day) throw badRequest('Hạn mức mỗi lần không được cao hơn hạn mức mỗi ngày.');
    return this.access.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        await c.query('SELECT platform_set_adjust_limits($1,$2,$3,$4,$5)',
          [input.once, input.day, input.reason, input.seenOnce, input.seenDay]);
        return { ok: true };
      }).catch(creditError));
  }

  adjust(a: PlatformContext, shop: string, body: unknown) {
    const input = parse(Adjustment, body);
    if (!input.delta) throw badRequest('Số Credit phải khác 0.');
    return this.access.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        const { rows } = await c.query('SELECT platform_adjust_credit($1,$2,$3,$4,$5,$6) AS balance',
          [shop, input.delta, input.category, input.note, input.reason, input.clientRef]);
        return { balance: Number(rows[0].balance) };
      }).catch(creditError));
  }

  ledger(a: PlatformContext, shop: string, query: unknown) {
    const { page, size } = readPaging(query);
    return this.db.withPlatform(a.userId, a.ip, async (c) =>
      (await c.query('SELECT platform_shop_ledger($1,$2,$3) AS ledger', [shop, page, size])).rows[0].ledger,
    ).catch(creditError);
  }
}
