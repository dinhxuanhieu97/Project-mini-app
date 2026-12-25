import { diagnosticText, canStore } from './zalo-diag';

describe('thông tin bản thử Zalo', () => {
  it('chỉ đưa tên tham số vào nội dung hiển thị và sao chép', () => {
    const url = new URL('https://h5.zdn.vn/zapps/123/?merchantId=private&key=secret&key=data#hidden');
    const text = diagnosticText('Zalo Android', url, true);
    for (const field of ['Zalo Android', url.origin, url.pathname, 'merchantId, key', 'Ghi và đọc được']) expect(text).toContain(field);
    expect(text).not.toMatch(/private|secret|data|hidden/);
  });

  it('cho biết khi không có tham số và không lưu được', () => {
    const text = diagnosticText('Zalo', new URL('https://h5.zdn.vn/'), false);
    expect(text).toContain('Không có');
    expect(text).toContain('Không ghi hoặc đọc được');
  });

  it('đọc lại đúng và dọn khóa thử, giữ dữ liệu cũ', () => {
    const data = new Map([['saas.cart.shop', 'giỏ']]);
    expect(canStore(() => ({ setItem: data.set.bind(data), getItem: (k) => data.get(k) ?? null, removeItem: data.delete.bind(data) }))).toBe(true);
    expect([...data]).toEqual([['saas.cart.shop', 'giỏ']]);
  });

  it('xử lý cả khi máy chặn truy cập, không ghi hoặc lỗi lúc đọc', () => {
    const denied = () => { throw new Error('bị chặn'); };
    expect(canStore(denied)).toBe(false);
    const storage = { setItem: jest.fn(), getItem: () => null, removeItem: jest.fn() };
    expect(canStore(() => storage)).toBe(false);
    expect(canStore(() => ({ ...storage, getItem: denied }))).toBe(false);
    expect(storage.removeItem).toHaveBeenCalledTimes(2);
  });
});
