/** Trang giới thiệu xuất HTML tĩnh, nginx phục vụ (saas-infra/docker/web.Dockerfile). */
/** @type {import('next').NextConfig} */
const config = { output: 'export', poweredByHeader: false, transpilePackages: ['@saas/ui'] };
export default config;
