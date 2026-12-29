/**
 * Địa chỉ trang giới thiệu (saas-web), nơi có Bảng giá, Hướng dẫn, Câu hỏi thường gặp cho header và footer công khai.
 * Đọc lúc chạy: `SITE_URL`, không có thì `https://${WEB_DOMAIN}` (cùng biến Caddy dùng cho saas-web);
 * máy dev dùng `http://localhost:3300`. Không biết địa chỉ thì trả `null`, nơi dùng ẩn các liên kết đó.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env['SITE_URL']?.trim();
  if (explicit) return explicit.replace(/\/$/, '');
  const domain = env['WEB_DOMAIN']?.trim();
  if (domain && !domain.endsWith('.localhost')) return `https://${domain}`;
  return env['NODE_ENV'] === 'production' ? null : 'http://localhost:3300';
}
