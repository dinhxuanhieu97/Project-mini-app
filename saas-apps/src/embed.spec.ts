import { APP_OPENED } from '@saas/schema';
import { announceOpened } from './embed';

describe('báo cho Portal biết app đã mở', () => {
  it('nằm trong khung của Portal thì báo cho trang chứa khung', () => {
    const parent = { postMessage: jest.fn() };
    announceOpened({ parent } as unknown as Window);
    expect(parent.postMessage).toHaveBeenCalledWith(APP_OPENED, '*');
  });

  it('khách mở thẳng thì không gửi gì', () => {
    const win = { postMessage: jest.fn() } as unknown as { parent: unknown; postMessage: jest.Mock };
    win.parent = win;
    announceOpened(win as unknown as Window);
    expect(win.postMessage).not.toHaveBeenCalled();
  });
});
