import { callbackSigned, codTicket, getZaloOrder, readNotify, reportCod } from './zalo-checkout';

// Khóa giả. Chữ ký mẫu tính bằng openssl theo công thức trong tài liệu Zalo, không dùng lại mã đang kiểm.
const app = { miniAppId: '3078029229150851770', zaloAppId: '3147814458995900336', key: 'test-private-key-1234' };
const ORDER = { id: '0193f000-0000-7000-8000-000000000001', merchantId: '0193f000-0000-7000-8000-000000000002', code: 'DH-ABC123', total: 50000 };
const reply = (body: unknown, status = 200) => jest.fn(async (..._args: any[]) => new Response(JSON.stringify(body), { status }));
const asFetch = (f: unknown) => f as typeof fetch;

describe('Zalo Checkout: chữ ký và lời gọi', () => {
  it('createOrder: ký các trường xếp theo từ điển, extradata và method là chuỗi JSON', () => {
    expect(codTicket(app, 'sandbox', ORDER)).toEqual({
      amount: 50000,
      desc: 'Đơn hàng DH-ABC123',
      item: [{ id: 'DH-ABC123', amount: 50000 }],
      extradata: JSON.stringify({ orderId: ORDER.id, merchantId: ORDER.merchantId }),
      method: '{"id":"COD_SANDBOX","isCustom":false}',
      mac: 'd227a685adc1bb935524bbfa7892a91fe0bc5dcf922632b02a9577af742f4c32',
    });
    expect(codTicket(app, 'production', ORDER).method).toBe('{"id":"COD","isCustom":false}');
  });

  it('notify: chỉ nhận đúng chữ ký, đúng app, đúng cách trả', () => {
    const data = { appId: app.miniAppId, orderId: '700001', method: 'COD' };
    const mac = '3750197eef8f78d4973370d09607156d71ed021169d57092ff93ba5e4330c1fe';
    expect(readNotify(app, { data, mac })).toEqual({ appId: app.miniAppId, zaloOrderId: '700001' });
    for (const bad of [null, {}, { data }, { data, mac: 'x' }, { data: { ...data, orderId: '700002' }, mac }, { data: { ...data, method: 'BANK' }, mac }, { data: { ...data, appId: '1' }, mac }]) expect(readNotify(app, bad)).toBeNull();
    expect(readNotify({ ...app, key: 'khoa-khac-hoan-toan' }, { data, mac })).toBeNull();
    // Chữ ký đúng nhưng của app khác thì cũng không nhận.
    expect(readNotify({ ...app, miniAppId: '11111', zaloAppId: '22222' }, { data, mac })).toBeNull();
  });

  it('callback: kiểm overallMac trên mọi trường', () => {
    const data = { orderId: '700001', appId: app.miniAppId, amount: 50000, resultCode: 1, method: 'COD' };
    expect(callbackSigned(app, { data, overallMac: '95735f51b1836ef0aaea9b957b1d5aa125bced96fb904f1b19e910e2fe33b1e4' })).toBe(true);
    expect(callbackSigned(app, { data: { ...data, amount: 1 }, overallMac: '95735f51b1836ef0aaea9b957b1d5aa125bced96fb904f1b19e910e2fe33b1e4' })).toBe(false);
    for (const bad of [null, {}, { data }, { data: 'x', overallMac: 'y' }]) expect(callbackSigned(app, bad)).toBe(false);
  });

  it('getOrderStatus: đọc số tiền và extradata, ở gốc hay trong data, có mã hóa URL hay không', async () => {
    const extradata = JSON.stringify({ orderId: ORDER.id, merchantId: ORDER.merchantId });
    const want = { amount: 50000, ref: { orderId: ORDER.id, merchantId: ORDER.merchantId } };
    const f = reply({ amount: 50000, method: 'COD', extradata: encodeURIComponent(extradata) });
    expect(await getZaloOrder(app, '700001', asFetch(f))).toEqual(want);
    const url = new URL(f.mock.calls[0]![0] as string);
    expect(url.origin + url.pathname).toBe('https://payment-mini.zalo.me/api/transaction/get-status');
    expect(Object.fromEntries(url.searchParams)).toEqual({ orderId: '700001', appId: app.miniAppId, mac: '408648691245419ed188ddb3cad05e8e8842c57e28811c9058a73b501bd00857' });
    expect(await getZaloOrder(app, '1', asFetch(reply({ data: { amount: '50000', extradata } })))).toEqual(want);
    expect(await getZaloOrder(app, '1', asFetch(reply({ amount: 50000, extradata: '%%%' })))).toEqual({ amount: 50000 });
    for (const f of [reply({ err: -2203 }), reply({ amount: 50000 }, 500), reply({ amount: 50000, method: 'BANK' }), jest.fn().mockRejectedValue(new Error('mất mạng'))]) expect(await getZaloOrder(app, '1', asFetch(f))).toBeNull();
  });

  it('updateOrderStatus: gọi đúng địa chỉ của COD, chỉ coi err = 0 là xong', async () => {
    const f = reply({ err: 0, msg: 'ok' });
    expect(await reportCod(app, '700001', 1, asFetch(f))).toEqual({ ok: true });
    const [url, init] = f.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('https://payment-mini.zalo.me/api/transaction/3078029229150851770/cod-callback-payment');
    expect(JSON.parse(String(init.body))).toEqual({ appId: app.miniAppId, orderId: '700001', resultCode: 1, mac: '04008461664aaed2c2e30107761fdf76cba84e18e6f0929f881d241f60ff43a7' });
    expect(await reportCod(app, '1', -1, asFetch(reply({ error: 0 })))).toEqual({ ok: true });
    expect(await reportCod(app, '1', 1, asFetch(reply({ err: -2001, error: 0 })))).toEqual({ ok: false, error: -2001 });
    expect(await reportCod(app, '1', 1, asFetch(reply({}, 502)))).toEqual({ ok: false, error: 502 });
  });
});
