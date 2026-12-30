import { ApiFail, api } from '../../../lib/client';
import { billFor, openOrder, requestIds } from './orders';

describe('tiền ở hộp mua tiện ích', () => {
  it.each([
    [149, 0, { used: 0, due: 149, left: 0 }],
    [149, 20, { used: 20, due: 129, left: 0 }],
    [149, 149, { used: 149, due: 0, left: 0 }],
    [149, 200, { used: 149, due: 0, left: 51 }],
  ])('giá %i, ví có %i', (price, balance, bill) => expect(billFor(price, balance)).toEqual(bill));
});

jest.mock('../../../lib/client', () => ({ ...jest.requireActual('../../../lib/client'), api: jest.fn() }));

describe('S591: thử mua lại', () => {
  const post = jest.mocked(api);
  const store = new Map<string, string>();
  beforeAll(() => {
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
      getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
    } });
  });
  beforeEach(() => {
    post.mockReset();
    requestIds.clear();
    store.clear();
  });
  it('tải lại trang vẫn dùng mã cũ, có kết quả thì xóa', async () => {
    post.mockRejectedValueOnce(new ApiFail(0, 'NETWORK', '')).mockResolvedValue({ grantedUntil: 'ok', order: null });
    await expect(openOrder('shop', 'a', 299, 'wallet')).rejects.toMatchObject({ code: 'NETWORK' });
    requestIds.clear(); // Như vừa tải lại trang.
    await openOrder('shop', 'a', 299, 'wallet');
    expect(post.mock.calls[1]![1]!.json).toEqual(post.mock.calls[0]![1]!.json);
    expect(store.size).toBe(0);
  });
  it.each([[0, 'NETWORK'], [201, 'BAD_RESPONSE'], [503, 'ERROR']] as const)('giữ mã sau %s %s dù mở món khác', async (status, code) => {
    const buy = (key = 'a') => openOrder('shop', key, 299, 'wallet');
    const id = (i: number) => (post.mock.calls[i]![1]!.json as { requestId: string }).requestId;
    post.mockRejectedValueOnce(new ApiFail(status, code, '')).mockResolvedValue({ grantedUntil: 'ok', order: null });
    await expect(buy()).rejects.toMatchObject({ code });
    await buy('b');
    await buy();
    await buy();
    expect(id(0)).toEqual(expect.any(String));
    expect(id(1)).not.toBe(id(0));
    expect(id(2)).toBe(id(0));
    expect(id(3)).not.toBe(id(0));
  });

  it('giữ mã nếu máy chủ trả về thân rỗng', async () => {
    post.mockResolvedValueOnce({});
    await expect(openOrder('shop', 'a', 299, 'wallet')).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
    expect(requestIds.size).toBe(1);
  });

  it.each(['PRICE_CHANGED', 'PAYMENT_CHANGED'])('bỏ mã khi biết chắc mua thất bại (%s)', async (code) => {
    post.mockRejectedValueOnce(new ApiFail(409, code, ''));
    await expect(openOrder('shop', 'a', 299, 'bank')).rejects.toMatchObject({ status: 409 });
    expect(post.mock.calls[0]![1]!.json).toMatchObject({ paymentMethod: 'bank' });
    expect(requestIds.size).toBe(0);
  });
});
