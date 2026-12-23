/**
 * Nối ZaloPay API v2 (docs.zalopay.vn: Create Order, Query Order Status, Callback). Mã thuần cộng một lớp gọi HTTP;
 * không ghi nhật ký nội dung gửi nhận vì có mã xác thực.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/** Địa chỉ là hằng số: shop không nhập được, nên không thể trỏ máy chủ đi nơi khác. */
export const ZALOPAY_URLS = { sandbox: 'https://sb-openapi.zalopay.vn/v2', production: 'https://openapi.zalopay.vn/v2' } as const;
export type ZaloPayEnv = keyof typeof ZALOPAY_URLS;

export interface ZaloPayKeys {
  appId: string;
  /** Ký lời gọi đi. */
  key1: string;
  /** Kiểm lời báo về. */
  key2: string;
}

const TIMEOUT_MS = 10_000;
/** Người trả tiền để trống không được; không gửi thông tin khách nên dùng một tên chung. */
const APP_USER = 'miniapp';

const sign = (key: string, text: string) => createHmac('sha256', key).update(text, 'utf8').digest('hex');

export function sameMac(expected: string, got: unknown): boolean {
  if (typeof got !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got.toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Mã giao dịch phải mở đầu bằng ngày theo giờ Việt Nam; kèm mã đơn để shop dò trên trang ZaloPay. */
export function newTransId(orderCode: string, now: Date, random: string): string {
  const day = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(2, 10).replaceAll('-', '');
  return `${day}_${orderCode.replace('-', '')}_${random}`;
}

export interface CreateInput {
  transId: string;
  amount: number;
  description: string;
  callbackUrl: string;
  expiresInSeconds: number;
  now: Date;
}

export function createBody(k: ZaloPayKeys, o: CreateInput) {
  // Mời QR đa năng: quét được bằng ZaloPay và app ngân hàng.
  const embed_data = JSON.stringify({ preferred_payment_method: ['vietqr'] });
  const item = '[]';
  const app_time = o.now.getTime();
  return {
    app_id: Number(k.appId),
    app_user: APP_USER,
    app_trans_id: o.transId,
    app_time,
    expire_duration_seconds: o.expiresInSeconds,
    amount: o.amount,
    description: o.description,
    callback_url: o.callbackUrl,
    item,
    embed_data,
    bank_code: '',
    mac: sign(k.key1, [k.appId, o.transId, APP_USER, o.amount, app_time, embed_data, item].join('|')),
  };
}

export const queryBody = (k: ZaloPayKeys, transId: string) => ({
  app_id: Number(k.appId),
  app_trans_id: transId,
  mac: sign(k.key1, [k.appId, transId, k.key1].join('|')),
});

export interface PaidNotice {
  amount: number;
  /** Mã giao dịch bên ZaloPay. */
  txnId: string | null;
  paidAt: Date | null;
}

const txnId = z.union([z.string(), z.number()]).transform(String);

const CallbackData = z.object({
  app_id: z.union([z.string(), z.number()]).transform(String),
  app_trans_id: z.string().min(1).max(60),
  amount: z.coerce.number().int().min(1),
  zp_trans_id: txnId,
  server_time: z.coerce.number().int().positive().optional().catch(undefined),
});
const Callback = z.object({ data: z.string().max(20_000), mac: z.string().max(200), type: z.coerce.number().optional() });

const at = (ms: number | undefined) => (ms ? new Date(ms) : null);

/** Đọc lời báo mà CHƯA tin: chỉ dùng `transId` để tìm khóa, rồi phải qua `verify`. */
export function readCallback(body: unknown): { transId: string; appId: string; notice: PaidNotice; verify: (key2: string) => boolean } | null {
  const outer = Callback.safeParse(body);
  // `type` 2 là lời báo liên kết ví, không phải tiền về.
  if (!outer.success || (outer.data.type ?? 1) !== 1) return null;
  const { data, mac } = outer.data;
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  const inner = CallbackData.safeParse(json);
  if (!inner.success) return null;
  const d = inner.data;
  return {
    transId: d.app_trans_id,
    appId: d.app_id,
    notice: { amount: d.amount, txnId: d.zp_trans_id, paidAt: at(d.server_time) },
    verify: (key2) => sameMac(sign(key2, data), mac),
  };
}

const Reply = z.object({
  return_code: z.number(),
  sub_return_code: z.number().optional(),
  qr_code: z.string().optional(),
  order_url: z.string().optional(),
  amount: z.coerce.number().optional().catch(undefined),
  zp_trans_id: txnId.optional().catch(undefined),
  server_time: z.coerce.number().optional().catch(undefined),
});
type Reply = z.infer<typeof Reply>;

/** Sai định dạng hoặc sai mã ứng dụng, chữ ký: lỗi nằm ở khóa shop nhập. */
const REJECTED = new Set([-401, -402]);
/** Cổng bận hoặc lỗi tạm: chưa nói gì về khoản tiền, phải hỏi lại. */
const TRANSIENT = new Set([-401, -402, -429, -500, -999]);

export type CreateResult = { ok: true; qr: string } | { ok: false; rejected: boolean };
export type QueryResult = { state: 'paid'; notice: PaidNotice } | { state: 'unpaid' | 'unknown' };

export class ZaloPayClient {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** `null` khi không nối được hoặc trả lời lạ. */
  private async post(path: 'create' | 'query', body: object): Promise<Reply | null> {
    try {
      const res = await this.fetchFn(`${this.baseUrl}/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return res.ok ? (Reply.safeParse(await res.json()).data ?? null) : null;
    } catch {
      return null;
    }
  }

  async create(k: ZaloPayKeys, o: CreateInput): Promise<CreateResult> {
    const r = await this.post('create', createBody(k, o));
    // Không có QR đa năng thì `order_url` cũng là nội dung QR, quét bằng app ZaloPay.
    const qr = r?.qr_code || r?.order_url;
    if (r?.return_code === 1 && qr) return { ok: true, qr };
    return { ok: false, rejected: REJECTED.has(r?.sub_return_code ?? 0) };
  }

  async query(k: ZaloPayKeys, transId: string): Promise<QueryResult> {
    const r = await this.post('query', queryBody(k, transId));
    if (r?.return_code === 1 && r.amount && Number.isInteger(r.amount) && r.amount > 0) {
      return { state: 'paid', notice: { amount: r.amount, txnId: r.zp_trans_id && r.zp_trans_id !== '0' ? r.zp_trans_id : null, paidAt: at(r.server_time) } };
    }
    return { state: r?.return_code === 2 && !TRANSIENT.has(r.sub_return_code ?? 0) ? 'unpaid' : 'unknown' };
  }

  /** Thử khóa bằng cách hỏi một mã không tồn tại. Chỉ kiểm được App ID và Key 1. */
  async checkKeys(k: ZaloPayKeys, transId: string): Promise<'ok' | 'rejected' | 'unreachable'> {
    const r = await this.post('query', queryBody(k, transId));
    if (!r) return 'unreachable';
    return r.sub_return_code === -402 ? 'rejected' : 'ok';
  }
}
