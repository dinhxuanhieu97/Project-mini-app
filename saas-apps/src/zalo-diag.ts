type ProbeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Chỉ kiểm tra được trong lần mở này. Truy cập window.localStorage cũng có thể ném lỗi. */
export function canStore(getStorage: () => ProbeStorage): boolean {
  try {
    const storage = getStorage();
    const key = 'saas.diag.' + crypto.randomUUID();
    storage.setItem(key, '1');
    try {
      return storage.getItem(key) === '1';
    } finally {
      storage.removeItem(key);
    }
  } catch {
    return false;
  }
}

export function diagnosticText(userAgent: string, location: Pick<Location, 'origin' | 'pathname' | 'search'>, stored: boolean) {
  const names = new Set(new URLSearchParams(location.search).keys());
  return [
    `Trình duyệt (User-Agent): ${userAgent}`,
    `Nguồn trang (Origin): ${location.origin}`,
    `Đường dẫn: ${location.pathname}`,
    `Tên tham số: ${[...names].join(', ') || 'Không có'}`,
    `Bộ nhớ trong lần mở này (localStorage): ${stored ? 'Ghi và đọc được' : 'Không ghi hoặc đọc được'}`,
  ].join('\n');
}
