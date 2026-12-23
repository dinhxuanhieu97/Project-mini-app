import { defineConfig, devices } from '@playwright/test';

/**
 * Kiểm trang chủ trên trình duyệt thật (S333). Mặc định chạy trên bản xuất tĩnh `out/` (chạy `pnpm build` trước);
 * đặt E2E_PORT khi nhiều bản cùng chạy test, đặt E2E_BASE_URL để chạy trên máy chủ đang bật (ví dụ http://localhost:3300).
 */
const baseURL = process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.E2E_PORT || 4310}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: process.env.E2E_BASE_URL ? undefined : { command: 'node e2e/serve.mjs', url: baseURL, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
