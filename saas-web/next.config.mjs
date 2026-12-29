import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

/** Mã phiên bản của ảnh chụp (S360): đổi khi bất kỳ ảnh nào trong public/shots đổi. Dùng ở content/shot-url.ts. */
const shots = new URL('./public/shots/', import.meta.url);
const hash = createHash('sha1');
for (const file of readdirSync(shots).sort()) hash.update(file).update(readFileSync(new URL(file, shots)));

// Không gửi yêu cầu tới video chưa quay trên bản xuất tĩnh.
const hasVideo = ['', '-en', '-zh-CN'].every((suffix) =>
  ['mp4', 'webm', 'webp'].every((ext) => existsSync(new URL(`./public/video/tao-cua-hang${suffix}.${ext}`, import.meta.url))),
);

/** Trang giới thiệu xuất HTML tĩnh, nginx phục vụ (saas-infra/docker/web.Dockerfile). */
/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  experimental: { globalNotFound: true },
  outputFileTracingRoot: resolve(import.meta.dirname, '..'),
  poweredByHeader: false,
  transpilePackages: ['@saas/ui'],
  env: { NEXT_PUBLIC_HOME_VIDEO: String(hasVideo), NEXT_PUBLIC_SHOTS_VERSION: hash.digest('hex').slice(0, 10) },
};
export default config;
