import { APP_OPENED } from '@saas/schema';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LiveFrame, LiveNotice, openedBy } from './LiveFrame';

describe('Khung bản web', () => {
  const frame = {} as Window;

  it('chỉ nhận tin "đã mở" từ đúng khung của mình', () => {
    expect(openedBy({ source: frame, data: APP_OPENED }, frame)).toBe(true);
    expect(openedBy({ source: {} as Window, data: APP_OPENED }, frame)).toBe(false);
    expect(openedBy({ source: frame, data: 'khác' }, frame)).toBe(false);
    expect(openedBy({ source: null, data: APP_OPENED }, null)).toBe(false);
  });

  it('đang tải thì nói đang tải, không để khung trắng', () => {
    const html = renderToStaticMarkup(createElement(LiveFrame, { src: 'https://a.vn/?merchantId=1' }));
    expect(html).toContain('Đang tải bản web…');
    expect(html).not.toContain('Thử lại');
  });

  it('không tải được thì báo lỗi và cho thử lại', () => {
    const html = renderToStaticMarkup(createElement(LiveNotice, { failed: true, onRetry: () => undefined }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Chưa tải được bản web');
    expect(html).toContain('>Thử lại</button>');
  });
});
