/** Khi một màn vẽ lỗi (S484). Mã thuần, có test. */
export const CRASH_KEY = 'saas.crashed';
const REPEAT_MS = 5 * 60_000;

/** Vừa mở lại mà lại lỗi: dữ liệu lưu trên máy có thể là nguyên nhân. */
export const crashedAgain = (previous: string | null, now: number): boolean => now - (Number(previous) || 0) < REPEAT_MS;

/** Chỉ giỏ và hồ sơ đã nhớ: mã đơn, lịch, phản ánh là đường duy nhất để khách xem lại nên không xóa. */
export const clearableKeys = (keys: string[]): string[] => keys.filter((k) => k.startsWith('saas.cart.') || k.startsWith('saas.lookup.'));
