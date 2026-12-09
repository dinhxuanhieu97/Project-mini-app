/** Kiểm biến môi trường của Portal lúc khởi động (T3). Production thiếu hoặc sai thì dừng. */
export function checkPortalEnv(env: Record<string, string | undefined>): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const errors: string[] = [];
  const url = (name: string, opts: { https: boolean }) => {
    const v = env[name];
    if (!v) return errors.push(`Thiếu biến môi trường ${name}`);
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      return errors.push(`${name} không phải URL hợp lệ`);
    }
    if (opts.https && u.protocol !== 'https:') errors.push(`${name} phải dùng https://`);
  };
  // API_URL là địa chỉ nội bộ Portal gọi API (có thể http trong mạng riêng); hai địa chỉ còn lại trình duyệt mở.
  url('API_URL', { https: false });
  url('PUBLIC_API_URL', { https: true });
  url('RUNTIME_URL', { https: true });
  return errors;
}
