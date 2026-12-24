/**
 * Nối ZaloPay API v2 (docs.zalopay.vn: Create Order, Query Order Status, Callback). Mã thuần cộng một lớp gọi HTTP;
 * không ghi nhật ký nội dung gửi nhận vì có mã xác thực.
 */
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { sameMac, type Callback, type CreateResult, type GatewayAdapter, type GatewayKeys, type PaidNotice, type PaymentRequest, type QueryResult } from './gateway-adapter';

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

const txnId = z.union([z.string(), z.number()]).transform(String);

const CallbackData = z.object({
  app_id: z.union([z.string(), z.number()]).transform(String),
  app_trans_id: z.string().min(1).max(60),
  amount: z.coerce.number().int().min(1),
  zp_trans_id: txnId,
  server_time: z.coerce.number().int().positive().optional().catch(undefined),
});
const CallbackBody = z.object({ data: z.string().max(20_000), mac: z.string().max(200), type: z.coerce.number().optional() });

const at = (ms: number | undefined) => (ms ? new Date(ms) : null);

/** Đọc lời báo mà CHƯA tin: chỉ dùng `transId` để tìm khóa, rồi phải qua `verify`. */
export function readCallback(body: unknown): { transId: string; appId: string; notice: PaidNotice; verify: (key2: string) => boolean } | null {
  const outer = CallbackBody.safeParse(body);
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
/** Quá nhiều yêu cầu, lỗi hệ thống, bảo trì: chưa trả lời câu hỏi, phải hỏi lại. */
const BUSY = new Set([-429, -500, -999]);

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
    return { state: r?.return_code === 2 && !REJECTED.has(r.sub_return_code ?? 0) && !BUSY.has(r.sub_return_code ?? 0) ? 'unpaid' : 'unknown' };
  }

  /** Thử khóa bằng cách hỏi một mã không tồn tại: khóa đúng thì ZaloPay trả -101. Chỉ kiểm được App ID và Key 1; Key 2 sai thì lộ ra ở lời báo đầu tiên. */
  async checkKeys(k: ZaloPayKeys, transId: string): Promise<'ok' | 'rejected' | 'unreachable'> {
    const r = await this.post('query', queryBody(k, transId));
    if (!r || BUSY.has(r.sub_return_code ?? 0)) return 'unreachable';
    return REJECTED.has(r.sub_return_code ?? 0) ? 'rejected' : 'ok';
  }
}

const keysOf = (k: GatewayKeys): ZaloPayKeys => ({ appId: k.publicId, key1: k.secrets.key1!, key2: k.secrets.key2! });

export class ZaloPayAdapter implements GatewayAdapter {
  readonly provider = 'zalopay';
  readonly timeoutMs = TIMEOUT_MS;
  readonly rejectedText = 'ZaloPay không nhận App ID hoặc Key 1 này. Sao chép lại từ trang ZaloPay rồi lưu.';
  readonly newRef = newTransId;
  private readonly client: ZaloPayClient;

  constructor(baseUrl: string, fetchFn?: typeof fetch) {
    this.client = new ZaloPayClient(baseUrl, fetchFn);
  }

  checkKeys(k: GatewayKeys, ref: string) {
    return this.client.checkKeys(keysOf(k), ref);
  }

  create(k: GatewayKeys, o: PaymentRequest) {
    return this.client.create(keysOf(k), { ...o, transId: o.ref });
  }

  query(k: GatewayKeys, ref: string) {
    return this.client.query(keysOf(k), ref);
  }
}

export function readZaloPayCallback(body: unknown): Callback | null {
  const cb = readCallback(body);
  return cb && { ref: cb.transId, notice: cb.notice, verify: (k) => cb.appId === k.publicId && cb.verify(k.secrets.key2!) };
}
