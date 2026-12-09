/**
 * Content-Security-Policy của Portal (S26). Script chỉ chạy khi mang nonce của lần tải trang (Next tự gắn nonce
 * vào script của nó khi đọc thấy CSP trong request, xem middleware.ts). Ảnh chỉ từ Portal, API (ảnh đã tải lên,
 * ảnh mẫu) và QR chuyển khoản SePay; khung xem trước chỉ nhúng runtime Mini App.
 */
export interface CspInput {
  nonce: string;
  dev: boolean;
  /** Địa chỉ công khai của API (nơi phát ảnh). */
  apiUrl: string;
  /** Địa chỉ runtime Mini App (khung xem trước). */
  runtimeUrl: string;
}

export const SEPAY_QR_ORIGIN = 'https://qr.sepay.vn';

const origin = (u: string) => {
  try {
    return new URL(u).origin;
  } catch {
    return null;
  }
};

export function buildCsp({ nonce, dev, apiUrl, runtimeUrl }: CspInput): string {
  const api = origin(apiUrl);
  const runtime = origin(runtimeUrl);
  const d: Record<string, string[]> = {
    'default-src': ["'self'"],
    // 'strict-dynamic': script do script có nonce nạp thêm (các phần của Next) cũng chạy được.
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    // React đặt thuộc tính style trực tiếp (màu thương hiệu, xem trước), nên cần 'unsafe-inline' cho style.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', ...(api ? [api] : []), SEPAY_QR_ORIGIN],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", ...(dev ? ['ws:', 'wss:'] : [])],
    'frame-src': runtime ? [runtime] : ["'none'"],
    'frame-ancestors': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'object-src': ["'none'"],
  };
  const parts = Object.entries(d).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (!dev) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}
