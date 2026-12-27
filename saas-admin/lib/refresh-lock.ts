import type { Tokens } from './bff';

/** Interface lock: cho phép coalesce nhiều Promise cùng key thành một. */
export interface RefreshLock {
  /**
   * Lấy Promise đang inflight cho `key` (refresh token).
   * Trả `undefined` nếu chưa có; nơi gọi phải tạo Promise mới và gọi `set`.
   */
  get(key: string): Promise<Tokens | null> | undefined;

  /**
   * Lưu Promise mới cho `key`.
   * @param ttlMs  Thời gian giữ entry sau khi resolve (để request đến trễ vẫn dùng được kết quả).
   */
  set(key: string, promise: Promise<Tokens | null>, ttlMs: number): void;

  /** Xóa entry (khi Promise reject). */
  delete(key: string): void;
}

/** In-process Map lock – đúng cho single-instance deployment. */
export class InMemoryLock implements RefreshLock {
  private readonly map = new Map<string, Promise<Tokens | null>>();

  get(key: string): Promise<Tokens | null> | undefined {
    return this.map.get(key);
  }

  set(key: string, promise: Promise<Tokens | null>, ttlMs: number): void {
    this.map.set(key, promise);
    promise.then(
      () => setTimeout(() => this.map.delete(key), ttlMs).unref?.(),
      () => this.map.delete(key),
    );
  }

  delete(key: string): void {
    this.map.delete(key);
  }
}
