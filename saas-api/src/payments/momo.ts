/**
 * Nối MoMo API v2 (developers.momo.vn: One-Time Payments, Check Transaction Status, Payment Notification, Result Codes).
 * Chỉ dùng mã QR; không mở `payUrl`, `deeplink` vì Mini App không đưa khách ra ngoài (ADR-001 D3).
 * Không ghi nhật ký nội dung gửi nhận vì có chữ ký.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { sameMac, type Callback, type CreateResult, type GatewayAdapter, type GatewayKeys, type PaymentRequest, type QueryResult } from './gateway-adapter';

/** Địa chỉ là hằng số: shop không nhập được, nên không thể trỏ máy chủ đi nơi khác. */
export const MOMO_URLS = { sandbox: 'https://test-payment.momo.vn/v2/gateway/api', production: 'https://payment.momo.vn/v2/gateway/api' } as const;
export type MoMoEnv = keyof typeof MOMO_URLS;

/** Tài liệu yêu cầu chờ ít nhất 30 giây. */
const TIMEOUT_MS = 30_000;

// Thứ tự trường trong chuỗi ký là cố định theo tài liệu.
const CREATE_KEYS = ['accessKey', 'amount', 'extraData', 'ipnUrl', 'orderId', 'orderInfo', 'partnerCode', 'redirectUrl', 'requestId', 'requestType'] as const;
const QUERY_KEYS = ['accessKey', 'orderId', 'partnerCode', 'requestId'] as const;
const IPN_KEYS = ['accessKey', 'amount', 'extraData', 'message', 'orderId', 'orderInfo', 'orderType', 'partnerCode', 'payType', 'requestId', 'responseTime', 'resultCode', 'transId'] as const;

export function signMoMo<K extends string>(keys: readonly K[], values: Record<K, string | number>, secretKey: string): string {
  return createHmac('sha256', secretKey).update(keys.map((k) => `${k}=${values[k]}`).join('&'), 'utf8').digest('hex');
}

export function createBody(k: GatewayKeys, o: PaymentRequest) {
  const signed = {
    partnerCode: k.publicId,
    requestId: o.ref,
    amount: o.amount,
    orderId: o.ref,
    orderInfo: o.description,
    redirectUrl: o.returnUrl,
    ipnUrl: o.callbackUrl,
    extraData: '',
    requestType: 'captureWallet',
  };
  return {
    ...signed,
    // Không đặt hạn của mã: tài liệu captureWallet không có trường này. Trả vào mã đã quá hạn phía mình vẫn được ghi nhận qua IPN và lần hỏi lại.
    lang: 'vi',
    signature: signMoMo(CREATE_KEYS, { ...signed, accessKey: k.secrets.accessKey! }, k.secrets.secretKey!),
  };
}

/** `requestId` phải mới ở mỗi lần gọi: MoMo từ chối mã lặp (40), hỏi lần hai sẽ không bao giờ thấy tiền về. */
export function queryBody(k: GatewayKeys, ref: string, requestId = randomBytes(12).toString('hex')) {
  const signed = { partnerCode: k.publicId, requestId, orderId: ref };
  return { ...signed, lang: 'vi', signature: signMoMo(QUERY_KEYS, { ...signed, accessKey: k.secrets.accessKey! }, k.secrets.secretKey!) };
}

const num = z.union([z.number(), z.string().regex(/^-?[0-9]{1,19}$/)]);
const text = z.string().max(5_000);
const Ipn = z.object({
  partnerCode: text,
  orderId: z.string().min(1).max(200),
  requestId: text,
  amount: num,
  orderInfo: text,
  orderType: text,
  transId: num,
  resultCode: num,
  message: text,
  payType: text,
  responseTime: num,
  extraData: text,
  signature: z.string().max(200),
});

const at = (ms: number) => (Number.isFinite(ms) && ms > 0 ? new Date(ms) : null);
const money = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const txn = (v: string | number | undefined) => (v && String(v) !== '0' ? String(v) : null);

export function readIpn(body: unknown): Callback | null {
  const r = Ipn.safeParse(body);
  if (!r.success) return null;
  const { signature, ...d } = r.data;
  const amount = money(d.amount);
  return {
    ref: d.orderId,
    // accessKey lấy từ khóa đã lưu, không lấy từ lời báo.
    verify: (k) => d.partnerCode === k.publicId && sameMac(signMoMo(IPN_KEYS, { ...d, accessKey: k.secrets.accessKey! }, k.secrets.secretKey!), signature),
    notice: Number(d.resultCode) === 0 && amount ? { amount, txnId: txn(d.transId), paidAt: at(Number(d.responseTime)) } : null,
  };
}

const Reply = z.object({
  resultCode: z.number(),
  qrCodeUrl: z.string().optional().catch(undefined),
  amount: z.number().optional().catch(undefined),
  transId: z.union([z.string(), z.number()]).optional().catch(undefined),
  responseTime: z.number().optional().catch(undefined),
});
type Reply = z.infer<typeof Reply>;

/** Sai Partner Code, Access Key hoặc chữ ký. */
const REJECTED = new Set([11, 13]);
/** Hệ thống MoMo bảo trì hoặc lỗi: chưa nói gì về khóa. */
const BUSY = new Set([10, 99]);
const AMOUNT_OUT_OF_RANGE = 22;
/**
 * Khoản đã kết thúc mà không có tiền: hết hạn, khách từ chối. Mọi mã khác 0 còn lại (1000, 7000, 9000 đang chờ,
 * hay mã chưa biết) đều phải hỏi lại, để không bao giờ bỏ sót tiền đã về.
 */
const ENDED = new Set([1005, 1006]);

export class MoMoAdapter implements GatewayAdapter {
  readonly provider = 'momo';
  readonly timeoutMs = TIMEOUT_MS;
  readonly rejectedText = 'MoMo không nhận ba thông tin này. Sao chép lại từ trang MoMo rồi lưu.';

  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  newRef(orderCode: string, _now: Date, random: string): string {
    return `${orderCode.replace('-', '')}-${random}`;
  }

  /** `null` khi không nối được hoặc trả lời lạ. Lỗi nghiệp vụ có thể đi kèm mã HTTP 4xx nên vẫn đọc nội dung. */
  private async post(path: 'create' | 'query', body: object): Promise<Reply | null> {
    try {
      const res = await this.fetchFn(`${this.baseUrl}/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8', accept: 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return Reply.safeParse(await res.json()).data ?? null;
    } catch {
      return null;
    }
  }

  async create(k: GatewayKeys, o: PaymentRequest): Promise<CreateResult> {
    const r = await this.post('create', createBody(k, o));
    if (r?.resultCode === 0 && r.qrCodeUrl) return { ok: true, qr: r.qrCodeUrl };
    // Thành công mà thiếu QR: MoMo chưa cấp quyền `qrCodeUrl` cho shop, chủ shop phải xin.
    return { ok: false, rejected: !!r && (r.resultCode === 0 || REJECTED.has(r.resultCode)), amount: r?.resultCode === AMOUNT_OUT_OF_RANGE };
  }

  async query(k: GatewayKeys, ref: string): Promise<QueryResult> {
    const r = await this.post('query', queryBody(k, ref));
    const amount = money(r?.amount);
    if (r?.resultCode === 0 && amount) return { state: 'paid', notice: { amount, txnId: txn(r.transId), paidAt: at(r.responseTime ?? 0) } };
    return { state: r && ENDED.has(r.resultCode) ? 'unpaid' : 'unknown' };
  }

  /** Hỏi một mã không tồn tại: chữ ký dùng cả ba thông tin nên kiểm được đủ. */
  async checkKeys(k: GatewayKeys, ref: string): Promise<'ok' | 'rejected' | 'unreachable'> {
    const r = await this.post('query', queryBody(k, ref));
    if (!r || BUSY.has(r.resultCode)) return 'unreachable';
    return REJECTED.has(r.resultCode) ? 'rejected' : 'ok';
  }
}
