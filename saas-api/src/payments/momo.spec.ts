import { createHmac } from 'node:crypto';
import { MoMoAdapter, createBody, queryBody, readIpn } from './momo';

const keys = { publicId: 'MOMOTEST', secrets: { accessKey: 'access-cho-test', secretKey: 'secret-cho-test-1' } };
const hmac = (text: string, key = keys.secrets.secretKey) => createHmac('sha256', key).update(text).digest('hex');
const order = { ref: 'DHABC234-01', amount: 50000, description: 'Thanh toán đơn DH-ABC234', callbackUrl: 'https://api.test/ipn?merchantId=1', returnUrl: 'https://api.test/xong', expiresInSeconds: 900, now: new Date() };

/** Chuỗi ký chép nguyên từ tài liệu, không dựng lại bằng mã đang kiểm. */
const ipnText = (b: Record<string, unknown>) =>
  `accessKey=access-cho-test&amount=${b.amount}&extraData=${b.extraData}&message=${b.message}&orderId=${b.orderId}&orderInfo=${b.orderInfo}&orderType=${b.orderType}&partnerCode=${b.partnerCode}&payType=${b.payType}&requestId=${b.requestId}&responseTime=${b.responseTime}&resultCode=${b.resultCode}&transId=${b.transId}`;
const body = { partnerCode: 'MOMOTEST', orderId: 'DHABC234-01', requestId: 'DHABC234-01', amount: 50000, orderInfo: 'Thanh toán đơn DH-ABC234', orderType: 'momo_wallet', transId: 4088878653, resultCode: 0, message: 'Thành công.', payType: 'qr', responseTime: 1766514600000, extraData: '' };
const signed = (patch: object = {}) => ({ ...body, ...patch, signature: hmac(ipnText({ ...body, ...patch })) });

describe('MoMo', () => {
  it('khớp chữ ký tính theo mã mẫu chính thức của MoMo', () => {
    // Khóa mẫu công khai: github.com/momo-wallet/payment/blob/master/nodejs/MoMo.js
    const k = { publicId: 'MOMO', secrets: { accessKey: 'F8BBA842ECF85', secretKey: 'K951B6PE1waDMi640xX08PD3vg6EkVlz' } };
    const b = createBody(k, { ...order, ref: 'MOMO1', description: 'pay with MoMo', callbackUrl: 'https://callback.url/notify', returnUrl: 'https://momo.vn/return' });
    const raw = 'accessKey=F8BBA842ECF85&amount=50000&extraData=&ipnUrl=https://callback.url/notify&orderId=MOMO1&orderInfo=pay with MoMo&partnerCode=MOMO&redirectUrl=https://momo.vn/return&requestId=MOMO1&requestType=captureWallet';
    expect(b.signature).toBe(hmac(raw, k.secrets.secretKey));
  });

  it('gói gửi đi không kèm accessKey; hỏi trạng thái ký đúng bốn trường, mã yêu cầu mới mỗi lần', () => {
    const b = createBody(keys, order);
    expect(b).toMatchObject({ amount: 50000, extraData: '', requestType: 'captureWallet' });
    expect(JSON.stringify(b)).not.toMatch(/access-cho-test|secret-cho-test/);
    expect(queryBody(keys, 'A', 'R1').signature).toBe(hmac('accessKey=access-cho-test&orderId=A&partnerCode=MOMOTEST&requestId=R1'));
    expect(queryBody(keys, 'A').requestId).not.toBe(queryBody(keys, 'A').requestId);
  });

  it('IPN: đúng chữ ký và đúng shop mới tin', () => {
    const cb = readIpn(signed())!;
    expect(cb).toMatchObject({ ref: 'DHABC234-01', notice: { amount: 50000, txnId: '4088878653', paidAt: new Date(1766514600000) } });
    expect(cb.verify(keys)).toBe(true);
    expect(cb.verify({ ...keys, publicId: 'KHAC' })).toBe(false);
    expect(cb.verify({ ...keys, secrets: { ...keys.secrets, secretKey: 'khoa-khac' } })).toBe(false);
    for (const patch of [{ amount: 90000 }, { orderId: 'KHAC' }, { resultCode: 1006 }, { accessKey: 'x', message: 'x' }]) expect(readIpn({ ...signed(), ...patch })!.verify(keys)).toBe(false);
    for (const bad of [null, {}, { ...signed(), signature: undefined }, { ...signed(), amount: null }, { ...signed(), orderInfo: { a: 1 } }]) expect(readIpn(bad)).toBeNull();
  });

  it.each([1000, 1005, 1006, 7000, 9000, 99])('IPN mã %i đúng chữ ký nhưng không phải tiền về', (resultCode) => {
    const cb = readIpn(signed({ resultCode }))!;
    expect([cb.verify(keys), cb.notice]).toEqual([true, null]);
  });

  const client = (reply: unknown, status = 200) => new MoMoAdapter('https://momo.test', (async () => new Response(JSON.stringify(reply), { status })) as typeof fetch);
  const down = new MoMoAdapter('https://momo.test', (async () => Promise.reject(new Error('mất mạng'))) as typeof fetch);

  it.each([
    [{ resultCode: 0, amount: 5000, transId: 9 }, 'paid'],
    [{ resultCode: 0 }, 'unknown'],
    [{ resultCode: 1005, amount: 5000 }, 'unpaid'],
    [{ resultCode: 1006, amount: 5000 }, 'unpaid'],
    [{ resultCode: 1000, amount: 5000 }, 'unknown'],
    [{ resultCode: 7000 }, 'unknown'],
    [{ resultCode: 9000, amount: 5000 }, 'unknown'],
    [{ resultCode: 12345 }, 'unknown'],
    ['lạ', 'unknown'],
  ])('hỏi trạng thái %j → %s', async (reply, state) => {
    expect((await client(reply).query(keys, 'x')).state).toBe(state);
  });

  it('mất mạng không phải là chưa trả; khóa sai đọc được cả khi HTTP 4xx', async () => {
    expect((await down.query(keys, 'x')).state).toBe('unknown');
    expect(await down.checkKeys(keys, 'x')).toBe('unreachable');
    expect(await client({ resultCode: 11 }, 400).checkKeys(keys, 'x')).toBe('rejected');
    expect(await client({ resultCode: 13 }, 401).checkKeys(keys, 'x')).toBe('rejected');
    expect(await client({ resultCode: 10 }, 503).checkKeys(keys, 'x')).toBe('unreachable');
    expect(await client({ resultCode: 42 }, 400).checkKeys(keys, 'x')).toBe('ok');
  });

  it('tạo mã: thiếu qrCodeUrl là chưa được cấp quyền, báo chủ shop; số tiền ngoài mức là lỗi riêng', async () => {
    expect(await client({ resultCode: 0, qrCodeUrl: 'momo://app?x=1', payUrl: 'https://a' }).create(keys, order)).toEqual({ ok: true, qr: 'momo://app?x=1' });
    expect(await client({ resultCode: 0, payUrl: 'https://a' }).create(keys, order)).toMatchObject({ ok: false, rejected: true });
    expect(await client({ resultCode: 11 }, 400).create(keys, order)).toMatchObject({ ok: false, rejected: true });
    expect(await client({ resultCode: 22 }, 400).create(keys, order)).toEqual({ ok: false, rejected: false, amount: true });
    expect(await down.create(keys, order)).toMatchObject({ ok: false, rejected: false });
  });
});
