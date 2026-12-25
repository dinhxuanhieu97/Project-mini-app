import { IpLimiter, limitKey } from './ip-limiter';

describe('limitKey', () => {
  it('gộp IPv6 theo /64, mọi cách viết ra một khóa', () => {
    const same = ['2001:db8:1:2::1', '2001:0DB8:0001:0002:ffff:1:2:3', '2001:db8:1:2:0:0:0:9', '2001:db8:1:2:a::'].map(limitKey);
    expect(new Set(same)).toEqual(new Set(['2001:db8:1:2::/64']));
    expect(limitKey('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(limitKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(limitKey('::1')).toBe('0:0:0:0::/64');
    expect(limitKey('fe80::1%en0')).toBe('fe80:0:0:0::/64');
  });

  it('IPv4 viết dạng IPv6 là IPv4; khóa ghép giữ phần sau; khóa không phải IP giữ nguyên', () => {
    expect(limitKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(limitKey('203.0.113.9')).toBe('203.0.113.9');
    expect(limitKey('2001:db8:1:2::1|a@b.vn')).toBe('2001:db8:1:2::/64|a@b.vn');
    for (const k of ['a@b.vn', 'unknown', '018f0c3e-0000-7000-8000-000000000000']) expect(limitKey(k)).toBe(k);
  });

  it('đổi địa chỉ trong cùng /64 không có thêm lượt; dải khác vẫn vào được', () => {
    const l = new IpLimiter(2, 60, () => new Error('hết lượt'));
    l.hit('2001:db8:1:2::1');
    l.hit('2001:db8:1:2::2');
    expect(() => l.hit('2001:db8:1:2::3')).toThrow('hết lượt');
    l.hit('2001:db8:1:3::1');
    l.clear('2001:db8:1:2::9');
    l.hit('2001:db8:1:2::3');
  });
});
