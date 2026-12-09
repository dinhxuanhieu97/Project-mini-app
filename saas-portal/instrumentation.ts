import { checkPortalEnv } from './lib/env-check';

/** Chạy một lần khi máy chủ Portal khởi động: cấu hình production sai thì dừng ngay (T3). */
export function register() {
  // Chỉ máy chủ Node; middleware chạy ở runtime edge không có process.exit.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const errors = checkPortalEnv(process.env);
  if (errors.length) {
    console.error(`Cấu hình Portal sai, dừng khởi động:\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
}
