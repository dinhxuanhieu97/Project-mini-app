import { crashText } from './crash-text';

describe('câu báo khi cả trang lỗi (S483)', () => {
  it('theo ngôn ngữ đã chọn trong cookie, lạ hoặc thiếu thì tiếng Việt', () => {
    expect(crashText('a=1; portal.locale=en').locale).toBe('en');
    expect(crashText('portal.locale=zh-CN').retry).toBe('重试');
    for (const c of ['', 'portal.locale=fr', 'xportal.locale=en']) expect(crashText(c)).toMatchObject({ locale: 'vi', title: 'Có lỗi xảy ra', retry: 'Thử lại' });
  });
});
