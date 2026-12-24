import { IMAGE_RETRY_DELAYS, retryImages } from './image-retry';

type Handler = (e: { target: unknown }) => void;

function image(src: string, broken = false) {
  const attrs = new Set<string>();
  const loads: string[] = [];
  let current = src;
  // Giống WebKit: gán lại đúng địa chỉ đang lỗi thì không tải, phải gỡ `src` trước.
  return {
    tagName: 'IMG', isConnected: true, complete: broken, naturalWidth: 0, attrs, loads,
    get src() { return current; },
    set src(v: string) { if (v !== current) loads.push(v); current = v; },
    setAttribute: (k: string) => attrs.add(k),
    removeAttribute: (k: string) => { if (k === 'src') current = ''; else attrs.delete(k); },
  };
}

function page(images: ReturnType<typeof image>[] = []) {
  const on: Record<string, Handler> = {};
  const root = {
    addEventListener: (type: string, h: Handler) => (on[type] = h),
    removeEventListener: (type: string) => delete on[type],
    querySelectorAll: () => images,
  } as unknown as Document;
  return { root, on };
}

describe('retryImages (S460)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('ảnh lỗi thì tải lại sau từng khoảng chờ, hết lượt thì thôi', () => {
    const { root, on } = page();
    const img = image('https://x.test/a');
    retryImages(root);
    for (let i = 1; i <= IMAGE_RETRY_DELAYS.length; i++) {
      on.error!({ target: img });
      expect(img.attrs.has('data-retrying')).toBe(true);
      expect(img.loads).toHaveLength(i - 1);
      jest.runAllTimers();
      expect(img.loads).toHaveLength(i);
    }
    on.error!({ target: img });
    jest.runAllTimers();
    expect(img.loads).toHaveLength(IMAGE_RETRY_DELAYS.length);
    expect(img.attrs.has('data-retrying')).toBe(false);
    // Giới hạn lượt tải của máy chủ tính theo phút: phải còn một lần thử sau đó.
    expect(IMAGE_RETRY_DELAYS.reduce((a, b) => a + b, 0)).toBeGreaterThan(60_000);
  });

  it('tải được thì hiện lại; ảnh đã lỗi từ trước khi mã chạy cũng được tải lại', () => {
    const img = image('https://x.test/a', true);
    const { root, on } = page([img]);
    retryImages(root);
    jest.advanceTimersByTime(3_000);
    expect(img.loads).toHaveLength(1);
    on.load!({ target: img });
    expect(img.attrs.has('data-retrying')).toBe(false);
  });

  it('không tải lại ảnh đã gỡ, đã đổi sang ảnh khác, hay sau khi dừng', () => {
    const { root, on } = page();
    const gone = image('https://x.test/a');
    const changed = image('https://x.test/b');
    const stopped = image('https://x.test/c');
    const stop = retryImages(root);
    on.error!({ target: gone });
    on.error!({ target: changed });
    gone.isConnected = false;
    changed.src = 'https://x.test/moi';
    jest.advanceTimersByTime(3_000);
    expect(gone.loads).toHaveLength(0);
    expect(changed.loads).toEqual(['https://x.test/moi']);
    on.error!({ target: stopped });
    stop();
    jest.runAllTimers();
    expect(stopped.loads).toHaveLength(0);
    expect(on.error).toBeUndefined();
  });
});
