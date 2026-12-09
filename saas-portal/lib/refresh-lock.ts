/**
 * RefreshLock – S24.
 *
 * Trừu tượng hoá "lock" dùng để đảm bảo nhiều request song song cùng mang
 * refresh token cũ chỉ gọi API làm mới MỘT lần duy nhất.
 *
 * Production single-instance: `InMemoryLock` (hành vi hiện tại).
 * Production multi-instance (PM2 cluster, container replicas): cần `RedisLock`.
 *
 * Chọn implementation qua env var REFRESH_LOCK_BACKEND=memory|redis (default: memory).
 * RedisLock là stub – không implement thật cho đến khi infra Redis sẵn sàng.
 */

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

/**
 * Redis-backed lock stub – TODO: implement khi infra Redis sẵn sàng (S24).
 *
 * Ý tưởng implementation:
 *   - `get`: SETNX key → nếu set được, chờ Pub/Sub channel `refresh:done:{key}`.
 *   - `set`: sau khi resolve, PUBLISH kết quả lên channel và SET cache key (TTL ngắn).
 *   - `delete`: DEL key, PUBLISH error signal.
 *
 * Hiện throw để tránh deploy nhầm mà không nhận ra.
 */
export class RedisLock implements RefreshLock {
  constructor(_redisUrl: string) {
    throw new Error('RedisLock chưa implement. Đặt REFRESH_LOCK_BACKEND=memory hoặc implement RedisLock trước khi dùng.');
  }

  // Các method dưới đây không bao giờ chạy được (constructor throw).
  get(_key: string): Promise<Tokens | null> | undefined { return undefined; }
  set(_key: string, _promise: Promise<Tokens | null>, _ttlMs: number): void { /* noop */ }
  delete(_key: string): void { /* noop */ }
}

/** Factory: tạo lock phù hợp theo env var. */
export function createRefreshLock(): RefreshLock {
  const backend = process.env['REFRESH_LOCK_BACKEND'] ?? 'memory';
  if (backend === 'redis') {
    const url = process.env['REDIS_URL'];
    if (!url) throw new Error('REDIS_URL bắt buộc khi REFRESH_LOCK_BACKEND=redis');
    return new RedisLock(url);
  }
  return new InMemoryLock();
}
