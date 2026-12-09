import { isLocalUrl, previewLink, qrModel } from './qr';

describe('qr', () => {
  it('dựng mô hình vuông, có ô đen', () => {
    const m = qrModel('https://app.example.com/?merchantId=1&preview=a.b');
    expect(m.size).toBeGreaterThanOrEqual(21);
    expect(m.path.startsWith('M')).toBe(true);
    expect(qrModel('a').size).toBe(21);
  });
  it('previewLink mã hóa tham số và bỏ dấu / cuối', () => {
    expect(previewLink('http://r.test/', 'id1', 'a.b-c_d')).toBe('http://r.test/?merchantId=id1&preview=a.b-c_d');
  });
  it('nhận ra địa chỉ chỉ chạy trên máy này', () => {
    for (const u of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://x.localhost']) expect(isLocalUrl(u)).toBe(true);
    for (const u of ['https://app.example.com', 'http://192.168.1.5:5173', 'rác']) expect(isLocalUrl(u)).toBe(false);
  });
});
