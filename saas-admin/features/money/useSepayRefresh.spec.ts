import { watchSepay } from './useSepayRefresh';

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

function setup() {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const watcher = watchSepay(win, doc);
  const refresh = jest.fn();
  const fire = (name: string) => win.dispatchEvent(new Event(name));
  function visibility(state: string) {
    doc.visibilityState = state;
    doc.dispatchEvent(new Event('visibilitychange'));
  }
  return { ...watcher, refresh, fire, visibility };
}

it('tính 10 phút từ lúc mở trang, kể cả khi dữ liệu đến muộn hoặc đổi trạng thái', () => {
  const { update, refresh, fire, stop } = setup();
  jest.advanceTimersByTime(5_000);
  update('waiting', refresh);
  jest.advanceTimersByTime(29_999);
  expect(refresh).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(refresh).toHaveBeenCalledTimes(1);
  update('error', refresh);
  jest.advanceTimersByTime(45 * 60_000);
  expect(refresh).toHaveBeenCalledTimes(19);
  expect(jest.getTimerCount()).toBe(0);
  fire('focus');
  expect(refresh).toHaveBeenCalledTimes(20);
  jest.advanceTimersByTime(30_000);
  expect(refresh).toHaveBeenCalledTimes(21);
  stop();
});

it('dừng khi ẩn, chỉ tải một lần khi quay lại và vẫn kiểm tra khi đã ok', () => {
  const { update, refresh, fire, visibility, stop } = setup();
  update('waiting', refresh);
  visibility('hidden');
  fire('focus');
  jest.advanceTimersByTime(60_000);
  expect(refresh).not.toHaveBeenCalled();
  visibility('visible');
  fire('focus');
  expect(refresh).toHaveBeenCalledTimes(1);
  update('ok', refresh);
  jest.advanceTimersByTime(60_000);
  expect(refresh).toHaveBeenCalledTimes(1);
  fire('blur');
  fire('focus');
  visibility('visible');
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(0);
  stop();
});

it.each(['expired', 'unmount'])('dọn timer và listener sau %s', (reason) => {
  const { update, refresh, fire, visibility, stop } = setup();
  update('error', refresh);
  if (reason === 'expired') fire('expired');
  else stop();
  expect(jest.getTimerCount()).toBe(0);
  update('waiting', refresh);
  fire('focus');
  visibility('hidden');
  visibility('visible');
  jest.advanceTimersByTime(60_000);
  expect(refresh).not.toHaveBeenCalled();
});
