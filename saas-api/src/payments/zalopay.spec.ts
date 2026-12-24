import { createHmac } from 'node:crypto';
import { ZaloPayClient, createBody, newTransId, queryBody, readCallback } from './zalopay';

const keys = { appId: '2554', key1: 'khoa-gui-di-cho-test', key2: 'khoa-nhan-ve-cho-test' };
const hmac = (key: string, text: string) => createHmac('sha256', key).update(text).digest('hex');
const now = new Date('2026-12-23T18:30:00Z'); // 01:30 ngày 24 giờ Việt Nam

describe('ZaloPay', () => {
  it('mã giao dịch theo ngày Việt Nam, không quá 40 ký tự', () => {
    expect(newTransId('DH-ABC234', now, '0123456789')).toBe('261224_DHABC234_0123456789');
  });

  it('ký lời gọi đúng thứ tự trường trong tài liệu, không kèm thông tin khách', () => {
    const b = createBody(keys, { transId: '261224_x', amount: 50000, description: 'Thanh toán đơn DH-1', callbackUrl: 'https://api.test/cb', expiresInSeconds: 900, now });
    expect(b.mac).toBe(hmac(keys.key1, `2554|261224_x|miniapp|50000|${now.getTime()}|${b.embed_data}|[]`));
    expect(b).toMatchObject({ app_id: 2554, amount: 50000, expire_duration_seconds: 900 });
    expect(queryBody(keys, '261224_x').mac).toBe(hmac(keys.key1, `2554|261224_x|${keys.key1}`));
  });

  it('lời báo: kiểm chữ ký trên nguyên chuỗi data', () => {
    const data = '{"app_id":2554, "app_trans_id":"261224_x","amount":50000,"zp_trans_id":261224000000123,"server_time":1766514600000}';
    const cb = readCallback({ data, mac: hmac(keys.key2, data), type: 1 })!;
    expect(cb).toMatchObject({ transId: '261224_x', appId: '2554', notice: { amount: 50000, txnId: '261224000000123' } });
    expect([cb.verify(keys.key2), cb.verify(keys.key1)]).toEqual([true, false]);
    expect(readCallback({ data: data.replace('50000', '60000'), mac: hmac(keys.key2, data) })!.verify(keys.key2)).toBe(false);
    for (const bad of [null, {}, { data: 1, mac: 'x' }, { data: '{', mac: 'x' }, { data: '{}', mac: 'x' }, { data, mac: 'x', type: 2 }]) expect(readCallback(bad)).toBeNull();
  });

  const client = (reply: unknown, status = 200) => new ZaloPayClient('https://zalopay.test/v2', (async () => new Response(JSON.stringify(reply), { status })) as typeof fetch);

  it.each([
    [{ return_code: 1, amount: 5000, zp_trans_id: 9 }, 'paid'],
    [{ return_code: 1 }, 'unknown'],
    [{ return_code: 3, is_processing: true }, 'unknown'],
    [{ return_code: 2, sub_return_code: -54 }, 'unpaid'],
    [{ return_code: 2, sub_return_code: -101 }, 'unpaid'],
    [{ return_code: 2, sub_return_code: -402 }, 'unknown'],
    [{ return_code: 2, sub_return_code: -500 }, 'unknown'],
    ['lạ', 'unknown'],
  ])('hỏi trạng thái %j → %s', async (reply, state) => {
    expect((await client(reply).query(keys, 'x')).state).toBe(state);
  });

  // Bảng mã: docs.zalopay.vn/docs/developer-tools/knowledge-base/status-codes
  it.each([[-101, 'ok'], [-401, 'rejected'], [-402, 'rejected'], [-429, 'unreachable'], [-500, 'unreachable'], [-999, 'unreachable']])('thử khóa: mã %i → %s', async (sub_return_code, result) => {
    expect(await client({ return_code: 2, sub_return_code }).checkKeys(keys, 'x')).toBe(result);
  });

  it('không nối được hoặc máy chủ lỗi thì không coi là chưa trả', async () => {
    const down = new ZaloPayClient('https://zalopay.test/v2', (async () => Promise.reject(new Error('mất mạng'))) as typeof fetch);
    expect((await down.query(keys, 'x')).state).toBe('unknown');
    expect(await down.checkKeys(keys, 'x')).toBe('unreachable');
    expect((await client({ return_code: 2 }, 503).query(keys, 'x')).state).toBe('unknown');
  });

  it('tạo mã: ưu tiên QR đa năng, thiếu thì dùng đường dẫn đơn', async () => {
    const order = { transId: 'x', amount: 1, description: '', callbackUrl: '', expiresInSeconds: 900, now };
    expect(await client({ return_code: 1, qr_code: '000201', order_url: 'https://a' }).create(keys, order)).toEqual({ ok: true, qr: '000201' });
    expect(await client({ return_code: 1, order_url: 'https://a' }).create(keys, order)).toEqual({ ok: true, qr: 'https://a' });
    expect(await client({ return_code: 1 }).create(keys, order)).toEqual({ ok: false, rejected: false });
    expect(await client({ return_code: 2, sub_return_code: -402 }).create(keys, order)).toEqual({ ok: false, rejected: true });
  });
});
