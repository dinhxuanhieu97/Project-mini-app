import { EMPTY_CUSTOMER, checkCustomer, gatewayDue, loadOrderHistory, loadPaymentMethods, loadQuote, reportZaloOrder, requestPayment, requestZaloCheckout, submitOrder } from './order';

const reply = (status: number, body: unknown) => (async () => ({ ok: status < 300, status, json: async () => body })) as unknown as typeof fetch;
const input = { clientRef: '0190a5f2-0000-7000-8000-000000000001', items: [], customer: { name: 'A', phone: '0912345678', address: 'Đường 1' }, expectedTotal: 0 };

describe('đặt hàng', () => {
  it('kiểm người nhận bằng tiếng Việt', () => {
    expect(Object.keys(checkCustomer(EMPTY_CUSTOMER)).sort()).toEqual(['address', 'name', 'phone']);
    expect(checkCustomer({ ...EMPTY_CUSTOMER, name: 'An', phone: '+84 912 345 678', address: '12 Lê Lợi' })).toEqual({});
    expect(checkCustomer({ ...EMPTY_CUSTOMER, name: 'An', phone: '12345', address: '12 Lê Lợi' }).phone).toContain('10 chữ số');
  });

  it('giá đổi thì báo cần tải lại; lỗi mạng, lỗi máy chủ, phản hồi lạ thì cho gửi lại', async () => {
    expect(await submitOrder('http://x', 'm', input, reply(409, { message: 'Giá vừa thay đổi.' }))).toEqual({ ok: false, message: 'Giá vừa thay đổi.', stale: true });
    expect(await submitOrder('http://x', 'm', input, reply(429, { message: 'Chậm lại' }))).toMatchObject({ message: 'Chậm lại', stale: false });
    for (const f of [reply(500, { message: 'stack' }), reply(201, {}), (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch]) {
      const r = await submitOrder('http://x', 'm', input, f);
      expect(r).toMatchObject({ ok: false, stale: false });
      expect(!r.ok && r.message).toContain('không bị tạo trùng');
    }
  });
});

describe('cách trả tiền', () => {
  const broken = (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch;

  it('chỉ mời cách máy chủ nói rõ là có; lỗi, máy chủ cũ hay cổng lạ thì bỏ qua', async () => {
    expect(await loadPaymentMethods('http://x', 'm', reply(200, { bankTransfer: true, gateways: ['zalopay', 'cong-moi'] }))).toEqual(['cod', 'zalopay', 'bank']);
    expect(await loadPaymentMethods('http://x', 'm', reply(200, { bankTransfer: false, gateways: ['zalopay', 'momo'] }))).toEqual(['cod', 'zalopay', 'momo']);
    expect(await loadPaymentMethods('http://x', 'm', reply(200, { bankTransfer: true }))).toEqual(['cod', 'bank']);
    // Shop chỉ có trả khi nhận là trả lời thật; hỏi không được thì phải phân biệt để báo khách (S485).
    expect(await loadPaymentMethods('http://x', 'm', reply(200, { bankTransfer: false, gateways: [] }))).toEqual(['cod']);
    for (const f of [reply(200, {}), reply(500, {}), reply(404, { bankTransfer: true, gateways: ['zalopay'] }), broken]) expect(await loadPaymentMethods('http://x', 'm', f)).toBeUndefined();
  });

  it('chỉ đòi trả qua cổng khi đơn còn mở và còn thiếu tiền', () => {
    const o = { paymentMethod: 'zalopay', status: 'new', total: 5000, paidAmount: 0 } as const;
    expect(gatewayDue(o)).toBe(5000);
    expect(gatewayDue({ ...o, paidAmount: 2000 })).toBe(3000);
    expect([gatewayDue({ ...o, paidAmount: 5000 }), gatewayDue({ ...o, status: 'cancelled' }), gatewayDue({ ...o, status: 'done' }), gatewayDue({ ...o, paymentMethod: 'cod' })]).toEqual([0, 0, 0, 0]);
    // Trong Zalo máy chủ báo cổng không dùng được: không hiện hộp quét mã của cổng (S432).
    expect(gatewayDue({ ...o, gatewayBlocked: true })).toBe(0);
  });

  it('xin mã: đọc mã hợp lệ; lỗi cổng, mất mạng hay trả lời lạ thì nói rõ đơn đã lưu', async () => {
    const payment = { provider: 'zalopay', amount: 5000, qrContent: '000201', expiresAt: '2026-12-23T10:00:00.000Z', expiresIn: 900 };
    expect(await requestPayment('http://x', 'm', 'r', reply(200, payment))).toEqual({ ok: true, payment });
    expect(await requestPayment('http://x', 'm', 'r', reply(409, { message: 'Tạm ngưng' }))).toEqual({ ok: false, message: 'Tạm ngưng' });
    for (const f of [reply(502, { message: 'x' }), reply(200, {}), broken]) expect(await requestPayment('http://x', 'm', 'r', f)).toMatchObject({ ok: false, message: expect.stringContaining('đã được lưu') });
  });
});

describe('cách nhận và tính tiền', () => {
  const quote = { methods: ['delivery', 'pickup'], fulfillment: 'delivery', lines: [], subtotal: 200000, discount: 0, shippingFee: 15000, total: 215000, notices: ['Mua thêm 55.000đ để được miễn phí giao'] };

  it('tới lấy thì không đòi địa chỉ, giao tận nơi thì có', () => {
    const form = { ...EMPTY_CUSTOMER, name: 'An', phone: '0912345678' };
    expect(checkCustomer(form, 'pickup')).toEqual({});
    expect(Object.keys(checkCustomer(form, 'delivery'))).toEqual(['address']);
    expect(Object.keys(checkCustomer(EMPTY_CUSTOMER, 'pickup')).sort()).toEqual(['name', 'phone']);
  });

  it('đọc số tiền máy chủ tính; món hết bán thì báo tải lại; mất mạng hay trả lời lạ thì mời thử lại, không tự bịa số', async () => {
    expect(await loadQuote('http://x', 'm', { items: [] }, reply(409, { code: 'VOUCHER_INVALID', message: 'Mã LAN20 vừa hết lượt.' }))).toEqual({ ok: false, message: 'Mã LAN20 vừa hết lượt.', stale: true, code: 'VOUCHER_INVALID' });
    expect(await loadQuote('http://x', 'm', { items: [] }, reply(409, { code: 'VOUCHER_INVALID', message: 'Hết lượt.', issues: [{ path: ['voucherCode'], message: 'CUSTOMER_LIMIT' }] }))).toMatchObject({ usedUp: true });
    expect(await loadQuote('http://x', 'm', { items: [] }, reply(200, quote))).toEqual({ ok: true, quote });
    expect(await loadQuote('http://x', 'm', { items: [] }, reply(409, { message: 'Có sản phẩm không còn bán' }))).toEqual({ ok: false, message: 'Có sản phẩm không còn bán', stale: true });
    for (const f of [reply(500, { message: 'stack' }), reply(200, { total: 1 }), (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch]) {
      const r = await loadQuote('http://x', 'm', { items: [] }, f);
      expect(r).toMatchObject({ ok: false, stale: false });
      expect(!r.ok && r.message).toContain('Thử lại');
    }
  });
});

describe('xác nhận đơn trong Zalo', () => {
  it('nhận tham số đã ký; máy chủ từ chối thì đưa câu của máy chủ, trả lời lạ thì nói đơn đã lưu', async () => {
    const ticket = { amount: 1000, desc: 'Đơn hàng DH-1', item: [{ id: 'DH-1', amount: 1000 }], extradata: '{}', method: '{}', mac: 'abc' };
    expect(await requestZaloCheckout('http://x', 'm', 'r', reply(200, ticket))).toEqual({ ok: true, ticket });
    expect(await requestZaloCheckout('http://x', 'm', 'r', reply(409, { message: 'Đơn này không cần xác nhận nữa.' }))).toEqual({ ok: false, message: 'Đơn này không cần xác nhận nữa.' });
    expect(await requestZaloCheckout('http://x', 'm', 'r', reply(200, {}))).toMatchObject({ ok: false, message: expect.stringContaining('đã được lưu') });
  });
  it('báo mã đơn Zalo hỏng thì bỏ qua', async () => {
    await expect(reportZaloOrder('http://x', 'm', 'r', '1', (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch)).resolves.toBeUndefined();
  });
});

describe('xem lại biên nhận khi cửa hàng chưa mở', () => {
  const cod = {
    code: 'DH-COD', status: 'new', subtotal: 50000, discount: 0, total: 50000,
    fulfillment: 'delivery', createdAt: '2026-12-31T10:00:00Z', items: [],
    paymentMethod: 'cod', paymentStatus: 'unpaid', paidAmount: 0, zaloUnconfirmed: true,
  };
  const bankRef = '0190a5f2-0000-7000-8000-000000000002';
  const goneRef = '0190a5f2-0000-7000-8000-000000000003';
  const confirmedRef = '0190a5f2-0000-7000-8000-000000000004';
  const path = (ref: string) => `http://x/v1/public/orders/${ref}?merchantId=shop`;

  it('chỉ hỏi bằng clientRef hợp lệ đã lưu và giữ mã đúng cho mỗi đơn COD', async () => {
    const confirmed = { ...cod, code: 'DH-XONG', zaloUnconfirmed: undefined };
    const fetchFn = jest.fn()
      .mockImplementationOnce(reply(200, cod))
      .mockImplementationOnce(reply(200, { ...cod, paymentMethod: 'bank' }))
      .mockImplementationOnce(reply(404, {}))
      .mockImplementationOnce(reply(200, confirmed));
    await expect(loadOrderHistory('http://x', 'shop', [input.clientRef, '..', bankRef, goneRef, confirmedRef], true, fetchFn)).resolves.toEqual({
      orders: [{ ref: input.clientRef, order: cod }, { ref: confirmedRef, order: confirmed }],
      failed: false,
    });
    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([path(input.clientRef), path(bankRef), path(goneRef), path(confirmedRef)]);
  });

  it('phân biệt lỗi tải cần thử lại và biên nhận không còn mở được', async () => {
    await expect(loadOrderHistory('http://x', 'shop', [goneRef], true, reply(404, {}))).resolves.toEqual({ orders: [], failed: false });
    await expect(loadOrderHistory('http://x', 'shop', [goneRef], true, reply(503, {}))).resolves.toEqual({ orders: [], failed: true });
  });
});
