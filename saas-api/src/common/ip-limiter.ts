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
    return (this.hits.get(key) ?? []).filter((t) => t > from);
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
    this.hits.set(key, recent);
    // Dọn các khóa đã hết cửa sổ để bộ nhớ không phình mãi.
    if (this.hits.size > 10000) {
      const from = now - this.windowSeconds * 1000;
      for (const [k, v] of this.hits) if ((v.at(-1) ?? 0) <= from) this.hits.delete(k);
    }
  }

  /** Xóa đếm của một khóa (đăng nhập đúng thì không tính các lần sai trước). */
  clear(key: string): void {
    this.hits.delete(key);
  }
}
