import { createRefresher, type Tokens } from './bff';
import { InMemoryLock, createRefreshLock, type RefreshLock } from './refresh-lock';

/** S24: khóa gộp làm mới token. */
const T: Tokens = { accessToken: 'a', refreshToken: 'r', expiresIn: 900 };

describe('InMemoryLock', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('giữ kết quả thêm ttl sau khi xong rồi tự xóa', async () => {
    const lock = new InMemoryLock();
    const p = Promise.resolve(T);
    lock.set('k', p, 1000);
    expect(lock.get('k')).toBe(p);
    await p;
    await Promise.resolve();
    jest.advanceTimersByTime(999);
    expect(lock.get('k')).toBe(p);
    jest.advanceTimersByTime(1);
    expect(lock.get('k')).toBeUndefined();
  });

  it('lỗi thì xóa ngay để lần sau thử lại', async () => {
    const lock = new InMemoryLock();
    const p = Promise.reject(new Error('503'));
    lock.set('k', p, 1000);
    await p.catch(() => undefined);
    await Promise.resolve();
    expect(lock.get('k')).toBeUndefined();
  });

  it('delete xóa khóa; khóa khác không bị ảnh hưởng', () => {
    const lock = new InMemoryLock();
    const p = new Promise<Tokens | null>(() => undefined);
    lock.set('a', p, 1000);
    lock.set('b', p, 1000);
    lock.delete('a');
    expect(lock.get('a')).toBeUndefined();
    expect(lock.get('b')).toBe(p);
  });
});

describe('createRefreshLock', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  it('mặc định dùng khóa trong bộ nhớ', () => {
    delete process.env.REFRESH_LOCK_BACKEND;
    expect(createRefreshLock()).toBeInstanceOf(InMemoryLock);
  });

  it('chọn redis mà thiếu REDIS_URL thì báo lỗi rõ ràng', () => {
    process.env.REFRESH_LOCK_BACKEND = 'redis';
    delete process.env.REDIS_URL;
    expect(() => createRefreshLock()).toThrow(/REDIS_URL/);
  });

  it('chọn redis khi RedisLock chưa làm thì dừng ngay, không lặng lẽ dùng bộ nhớ', () => {
    process.env.REFRESH_LOCK_BACKEND = 'redis';
    process.env.REDIS_URL = 'redis://localhost:6379';
    expect(() => createRefreshLock()).toThrow(/chưa implement/);
  });
});

describe('createRefresher dùng khóa được truyền vào', () => {
  it('khóa có sẵn kết quả thì không gọi API', async () => {
    const shared = Promise.resolve(T);
    const lock: RefreshLock = { get: jest.fn(() => shared), set: jest.fn(), delete: jest.fn() };
    const f = jest.fn();
    expect(await createRefresher('http://api', f as unknown as typeof fetch, 30_000, lock)('r-old')).toEqual(T);
    expect(f).not.toHaveBeenCalled();
    expect(lock.get).toHaveBeenCalledWith('r-old');
  });

  it('chưa có thì gọi API một lần và ghi vào khóa với ttl', async () => {
    const lock: RefreshLock = { get: jest.fn(() => undefined), set: jest.fn(), delete: jest.fn() };
    const f = jest.fn(async () => new Response(JSON.stringify(T), { status: 200, headers: { 'content-type': 'application/json' } }));
    expect(await createRefresher('http://api', f as unknown as typeof fetch, 5_000, lock)('r-old')).toEqual(T);
    expect(f).toHaveBeenCalledTimes(1);
    expect(lock.set).toHaveBeenCalledWith('r-old', expect.any(Promise), 5_000);
  });
});
