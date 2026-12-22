import { EMPTY_CUSTOMER, checkCustomer, loadBankTransfer, loadQuote, submitOrder } from './order';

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

describe('chuyển khoản', () => {
  it('chỉ mời chuyển khoản khi máy chủ nói rõ là có; lỗi thì thôi', async () => {
    expect(await loadBankTransfer('http://x', 'm', reply(200, { bankTransfer: true }))).toBe(true);
    for (const f of [reply(200, {}), reply(404, { bankTransfer: true }), (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch]) {
      expect(await loadBankTransfer('http://x', 'm', f)).toBe(false);
    }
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
    expect(await loadQuote('http://x', 'm', { items: [] }, reply(200, quote))).toEqual({ ok: true, quote });
    expect(await loadQuote('http://x', 'm', { items: [] }, reply(409, { message: 'Có sản phẩm không còn bán' }))).toEqual({ ok: false, message: 'Có sản phẩm không còn bán', stale: true });
    for (const f of [reply(500, { message: 'stack' }), reply(200, { total: 1 }), (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch]) {
      const r = await loadQuote('http://x', 'm', { items: [] }, f);
      expect(r).toMatchObject({ ok: false, stale: false });
      expect(!r.ok && r.message).toContain('Thử lại');
    }
  });
});
