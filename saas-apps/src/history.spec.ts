import { createBackGuard } from './history';

/** Mô phỏng lịch sử trình duyệt: back() bỏ mục cuối và báo popstate (như trình duyệt, nhưng đồng bộ). */
function fakeHistory() {
  const entries: unknown[] = ['start'];
  let onPop: () => void = () => {};
  return {
    entries,
    listen(fn: () => void) {
      onPop = fn;
    },
    pushState(data: unknown) {
      entries.push(data);
    },
    back() {
      if (entries.length > 1) {
        entries.pop();
        onPop();
      }
    },
  };
}

/** App giả: ngăn xếp màn + guard, giống cách App.tsx nối. Trả về số lần "thoát app" (back khi không còn lịch sử). */
function setup() {
  const h = fakeHistory();
  const guard = createBackGuard(h);
  const app = { depth: 1, exits: 0 };
  const setDepth = (d: number) => {
    app.depth = d;
    guard.sync(d);
  };
  h.listen(() => {
    if (guard.onPop(app.depth)) setDepth(app.depth - 1);
  });
  /** Nút back của Zalo: còn lịch sử thì back, hết thì thoát. */
  const zaloBack = () => (h.entries.length > 1 ? h.back() : (app.exits += 1));
  return { h, app, setDepth, zaloBack };
}

describe('nút back của Zalo (S16)', () => {
  it('ở Trang chủ: không thêm lịch sử, back là thoát app', () => {
    const { h, app, setDepth, zaloBack } = setup();
    setDepth(1);
    expect(h.entries).toHaveLength(1);
    zaloBack();
    expect(app.exits).toBe(1);
  });

  it('mở 3 màn con: back lùi từng màn, về Trang chủ rồi back nữa mới thoát', () => {
    const { h, app, setDepth, zaloBack } = setup();
    setDepth(2);
    setDepth(3);
    setDepth(4);
    expect(h.entries).toHaveLength(2); // chỉ một mục chặn, không chồng theo số màn
    zaloBack();
    expect(app.depth).toBe(3);
    zaloBack();
    expect(app.depth).toBe(2);
    zaloBack();
    expect(app.depth).toBe(1);
    expect(app.exits).toBe(0);
    zaloBack();
    expect(app.exits).toBe(1);
  });

  it('về Trang chủ bằng nút trong app: mục chặn được bỏ, back tiếp theo thoát app ngay', () => {
    const { h, app, setDepth, zaloBack } = setup();
    setDepth(2);
    setDepth(3);
    setDepth(1); // bấm tab Trang chủ
    expect(h.entries).toHaveLength(1);
    expect(app.depth).toBe(1);
    zaloBack();
    expect(app.exits).toBe(1);
  });

  it('popstate do chính guard gây ra không làm lùi thêm màn', () => {
    const { app, setDepth } = setup();
    setDepth(2);
    setDepth(1);
    setDepth(2);
    expect(app.depth).toBe(2);
  });
});
