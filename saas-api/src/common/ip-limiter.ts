import { isIPv6 } from 'node:net';

/**
 * Khóa đếm: một máy IPv6 thường có cả dải /64 để tự đổi địa chỉ, nên gộp theo /64. IPv4 viết dạng IPv6 (`::ffff:1.2.3.4`) đếm như IPv4.
 * Khóa ghép (`ip|email`) chỉ đổi phần IP; khóa không phải IP giữ nguyên.
 */
export function limitKey(key: string): string {
  const cut = key.indexOf('|');
  const ip = (cut < 0 ? key : key.slice(0, cut)).split('%')[0]!;
  if (!isIPv6(ip)) return key;
  const rest = cut < 0 ? '' : key.slice(cut);
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]! + rest;
  // Phần đầu luôn đủ 4 nhóm trước "::", hoặc "::" thay cho các nhóm 0.
  const [head = '', tail] = ip.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const after = tail ? tail.split(':').flatMap((g) => (g.includes('.') ? ['0', '0'] : [g])) : [];
    while (groups.length + after.length < 8) groups.push('0');
    groups.push(...after);
  }
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64${rest}`;
}

/**
 * Giới hạn số lần theo một khóa (IP, IP + email, người dùng) trong một cửa sổ, đếm trong bộ nhớ tiến trình (S37, S11).
 * Chạy nhiều tiến trình API thì mỗi tiến trình đếm riêng: chuyển sang Redis trước khi mở rộng.
 */
export class IpLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowSeconds: number,
    private readonly reject: () => Error,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string, now: number): number[] {
    const from = now - this.windowSeconds * 1000;
    return (this.hits.get(limitKey(key)) ?? []).filter((t) => t > from);
  }

  /** Đếm một lần; vượt giới hạn thì ném lỗi (lần bị chặn không được đếm). */
  hit(key: string): void {
    this.check(key);
    this.count(key);
  }

  /** Ném lỗi nếu đã hết lượt, không đếm. Dùng cùng `count` khi chỉ đếm lần thất bại. */
  check(key: string): void {
    if (this.isFull(key)) throw this.reject();
  }

  /** Đã hết lượt chưa, cho nơi muốn đổi cách trả lời thay vì báo lỗi. */
  isFull(key: string): boolean {
    return this.recent(key, this.now()).length >= this.max;
  }

  count(key: string): void {
    const now = this.now();
    const recent = this.recent(key, now);
    recent.push(now);
    this.hits.set(limitKey(key), recent);
    // Dọn các khóa đã hết cửa sổ để bộ nhớ không phình mãi.
    if (this.hits.size > 10000) {
      const from = now - this.windowSeconds * 1000;
      for (const [k, v] of this.hits) if ((v.at(-1) ?? 0) <= from) this.hits.delete(k);
    }
  }

  /** Xóa đếm của một khóa (đăng nhập đúng thì không tính các lần sai trước). */
  clear(key: string): void {
    this.hits.delete(limitKey(key));
  }
}
