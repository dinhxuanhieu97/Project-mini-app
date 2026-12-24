import { announceSignedIn } from '../../../lib/announce-signed-in';
import { SIGNED_IN_SIGNAL_KEY } from '../../../lib/session-keys';
import { watchSignedIn } from './watch-signed-in';

const flush = () => new Promise((r) => setImmediate(r));

function setup(check: () => Promise<boolean>) {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const signedIn = jest.fn();
  const signedOut = jest.fn();
  const stop = watchSignedIn({ win, doc, check, signedIn, signedOut, timeoutMs: 10 });
  return { win, doc, signedIn, signedOut, stop };
}

describe('watchSignedIn', () => {
  it('đã đăng nhập thì rời trang đúng một lần', async () => {
    const check = jest.fn(async () => true);
    const s = setup(check);
    await flush();
    s.win.dispatchEvent(new Event('focus'));
    await flush();
    expect(s.signedIn).toHaveBeenCalledTimes(1);
    expect(s.signedOut).not.toHaveBeenCalled();
    expect(check).toHaveBeenCalledTimes(1);
  });

  it.each(['visibilitychange', 'focus', 'pageshow'])('đăng nhập ở tab khác rồi quay lại (%s) thì rời trang', async (event) => {
    let ok = false;
    const s = setup(async () => ok);
    await flush();
    expect(s.signedOut).toHaveBeenCalled();
    expect(s.signedIn).not.toHaveBeenCalled();
    ok = true;
    (event === 'visibilitychange' ? s.doc : s.win).dispatchEvent(new Event(event));
    await flush();
    expect(s.signedIn).toHaveBeenCalledTimes(1);
    s.stop();
  });

  const storage = (key: string) => Object.assign(new Event('storage'), { key, newValue: '1' });

  it('tab khác báo đã vào thì hỏi ngay, kể cả đang ẩn, và chỉ rời trang khi phiên có thật', async () => {
    let ok = false;
    const check = jest.fn(async () => ok);
    const s = setup(check);
    await flush();
    s.doc.visibilityState = 'hidden';
    s.win.dispatchEvent(storage('khoa.khac'));
    expect(check).toHaveBeenCalledTimes(1);
    s.win.dispatchEvent(storage(SIGNED_IN_SIGNAL_KEY));
    await flush();
    expect(s.signedIn).not.toHaveBeenCalled();
    ok = true;
    s.win.dispatchEvent(storage(SIGNED_IN_SIGNAL_KEY));
    await flush();
    expect(s.signedIn).toHaveBeenCalledTimes(1);
  });

  it('tín hiệu chỉ mang giờ ghi; trình duyệt chặn lưu trữ thì bỏ qua', () => {
    const setItem = jest.fn();
    announceSignedIn({ setItem });
    expect(setItem).toHaveBeenCalledWith(SIGNED_IN_SIGNAL_KEY, expect.stringMatching(/^\d+$/));
    expect(() => announceSignedIn({ setItem: () => { throw new Error('chặn'); } })).not.toThrow();
  });

  it('tab đang ẩn thì không hỏi', async () => {
    const check = jest.fn(async () => false);
    const s = setup(check);
    await flush();
    s.doc.visibilityState = 'hidden';
    s.doc.dispatchEvent(new Event('visibilitychange'));
    expect(check).toHaveBeenCalledTimes(1);
    s.stop();
  });

  it('API lỗi hoặc treo thì vẫn hiện form', async () => {
    const failed = setup(async () => Promise.reject(new Error('mạng')));
    const hung = setup(() => new Promise<boolean>(() => undefined));
    await new Promise((r) => setTimeout(r, 20));
    expect(failed.signedOut).toHaveBeenCalled();
    expect(hung.signedOut).toHaveBeenCalled();
    expect(hung.signedIn).not.toHaveBeenCalled();
    failed.stop();
    hung.stop();
  });

  it('gỡ rồi thì câu trả lời tới muộn không làm gì', async () => {
    const s = setup(async () => true);
    s.stop();
    await flush();
    expect(s.signedIn).not.toHaveBeenCalled();
    expect(s.signedOut).not.toHaveBeenCalled();
  });
});
