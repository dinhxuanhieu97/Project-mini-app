import { join } from 'node:path';

/** @type {import('next').NextConfig} */
const config = {
  // Ảnh Docker chỉ chép bản chạy độc lập (infra/docker/admin.Dockerfile); gốc monorepo để lấy đủ gói dùng chung.
  output: 'standalone',
  outputFileTracingRoot: join(import.meta.dirname, '..'),
  transpilePackages: ['@saas/schema'],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};
export default config;
