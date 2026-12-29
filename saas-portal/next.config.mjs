import { join } from 'node:path';

/** @type {import('next').NextConfig} */
const config = {
  // Ảnh Docker chỉ chép bản chạy độc lập (infra/docker/portal.Dockerfile); gốc monorepo để lấy đủ gói dùng chung.
  output: 'standalone',
  outputFileTracingRoot: join(import.meta.dirname, '..'),
  transpilePackages: ['@saas/schema', '@saas/blocks', '@saas/ui'],
  poweredByHeader: false,
  // Kho mẫu đổi địa chỉ từ /mau sang /kho-mau: giữ link cũ (email, trang giới thiệu, đã lưu) còn dùng được. Query như ?doi=1 được giữ nguyên.
  async redirects() {
    return [
      { source: '/mau', destination: '/kho-mau', permanent: true },
      { source: '/mau/:path*', destination: '/kho-mau/:path*', permanent: true },
      // Trang chủ khách chỉ có một địa chỉ là `/`.
      { source: '/trang-chu', destination: '/', permanent: false },
    ];
  },
  // Khách chưa có dấu đăng nhập mở `/` thì thấy trang chủ giới thiệu (S571, xem lib/guest-home.ts). Đặt ở đây, không đặt trong
  // middleware: bản standalone coi địa chỉ do middleware đổi là máy chủ khác, trang gọi vòng lại chính nó.
  async rewrites() {
    return {
      beforeFiles: [{ source: '/', missing: [{ type: 'cookie', key: 'portal.signed' }], destination: '/trang-chu' }],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};
export default config;
