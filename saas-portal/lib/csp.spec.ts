import { SEPAY_QR_ORIGIN, buildCsp } from './csp';

const directive = (csp: string, name: string) => csp.split('; ').find((p) => p.startsWith(`${name} `))?.split(' ').slice(1) ?? [];

describe('buildCsp', () => {
  const prod = buildCsp({ nonce: 'abc123', dev: false, apiUrl: 'https://api.example.vn/', runtimeUrl: 'https://app.example.vn/x' });

  it('script chỉ chạy khi có nonce; không unsafe-inline, không unsafe-eval ở production', () => {
    expect(directive(prod, 'script-src')).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(prod).not.toMatch(/script-src[^;]*unsafe/);
  });

  it('ảnh từ API và QR SePay; khung chỉ nhúng runtime; không cho trang khác nhúng Portal', () => {
    expect(directive(prod, 'img-src')).toEqual(["'self'", 'data:', 'blob:', 'https://api.example.vn', SEPAY_QR_ORIGIN]);
    expect(directive(prod, 'frame-src')).toEqual(['https://app.example.vn']);
    expect(directive(prod, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(prod, 'object-src')).toEqual(["'none'"]);
    expect(prod).toMatch(/upgrade-insecure-requests$/);
  });

  it('dev: cho eval và websocket của Next (HMR), không ép https', () => {
    const dev = buildCsp({ nonce: 'n', dev: true, apiUrl: 'http://localhost:4100', runtimeUrl: 'http://localhost:5173' });
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(dev, 'connect-src')).toEqual(["'self'", 'ws:', 'wss:']);
    expect(dev).not.toMatch(/upgrade-insecure-requests/);
  });

  it('URL hỏng thì bỏ, không sinh chỉ thị sai', () => {
    const csp = buildCsp({ nonce: 'n', dev: false, apiUrl: 'khong-phai-url', runtimeUrl: '' });
    expect(directive(csp, 'img-src')).toEqual(["'self'", 'data:', 'blob:', SEPAY_QR_ORIGIN]);
    expect(directive(csp, 'frame-src')).toEqual(["'none'"]);
  });
});
