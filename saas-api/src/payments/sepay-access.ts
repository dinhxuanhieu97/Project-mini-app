import { Inject, Injectable } from '@nestjs/common';
import type { AutoCheck } from '@saas/schema';
import { z } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { SecretBox } from '../alerts/secret-box';
import { ApiError } from '../common/errors';
import { ALERT_OPTIONS, GATEWAY_OPTIONS } from '../tokens';
import type { GatewayOptions } from './gateways.service';
import { SepayApi, type Failure } from './sepay-api';

export function autoCheck(row: any): AutoCheck {
  if (!row) return { on: false };
  if (row.last_error) return { on: true, state: 'error', at: new Date(row.last_error_at).toISOString(), error: row.last_error };
  return row.last_ok_at ? { on: true, state: 'ok', at: new Date(row.last_ok_at).toISOString() } : { on: true, state: 'waiting' };
}

const errors = {
  BAD_TOKEN: 'Khóa API sai hoặc đã tắt. Hãy chép lại khóa đang hoạt động từ SePay.',
  IP_BLOCKED: 'Vào API Access trên SePay, sửa khóa và chọn “Mọi IP”.',
  ACCOUNT_MISSING: 'Khóa này không thấy tài khoản nhận tiền. Hãy kiểm tra số tài khoản và công ty trên SePay.',
  RATE_LIMITED: 'SePay đang giới hạn số lần kiểm tra. Hãy thử lại sau.',
  UNREACHABLE: 'Chưa kết nối được với SePay. Hãy thử lại sau.',
};
const failure = (code: keyof typeof errors) => new ApiError(code === 'UNREACHABLE' ? 503 : 400, 'SEPAY_' + code, errors[code]);

@Injectable()
export class SepayAccess {
  readonly webhookBox: SecretBox;
  readonly serverIps: string[];
  readonly api: SepayApi;
  readonly box: SecretBox;
  constructor(@Inject(GATEWAY_OPTIONS) opts: GatewayOptions, @Inject(ALERT_OPTIONS) alerts: AlertOptions) {
    this.webhookBox = new SecretBox(alerts.secretKey, 'sepay-webhook-v1');
    this.serverIps = opts.serverIps ?? [];
    this.api = new SepayApi(opts.fetch, opts.now);
    this.box = new SecretBox(alerts.secretKey, 'sepay-api-v1');
  }

  async check(token: string, number: string): Promise<Failure | 'ACCOUNT_MISSING' | null> {
    for (let page = 1; ; page++) {
      const result = await this.api.accounts(token, page);
      if (result.kind !== 'ok') return result.kind;
      if (result.rows.some(r => r.account_number.toUpperCase() === number.toUpperCase())) return null;
      if (!result.more) return 'ACCOUNT_MISSING';
    }
  }

  async verify(raw: unknown, number: string) {
    const parsed = z.string().trim().regex(/^[!-~]{1,2048}$/).safeParse(raw);
    if (!parsed.success) throw failure('BAD_TOKEN');
    const error = await this.check(parsed.data, number);
    if (error === 'IP_BLOCKED' && this.serverIps.length)
      throw new ApiError(400, 'SEPAY_IP_BLOCKED', `Vào API Access trên SePay, sửa khóa và cho phép IP ${this.serverIps.join(', ')}.`);
    if (error) throw failure(error);
    return parsed.data;
  }
}
