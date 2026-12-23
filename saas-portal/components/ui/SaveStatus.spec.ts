import { createElement } from 'react';
import { renderText as renderToStaticMarkup } from '../../lib/i18n/testing';
import { SaveStatus } from './SaveStatus';

const html = (p: Parameters<typeof SaveStatus>[0]) => renderToStaticMarkup(createElement(SaveStatus, p));

describe('Tình trạng lưu cạnh nút', () => {
  it('lỗi được ưu tiên, rồi đã lưu, rồi chưa lưu; chưa làm gì thì trống', () => {
    expect(html({ saved: false, dirty: true, failed: true })).toContain('Chưa lưu được');
    expect(html({ saved: true, dirty: false, failed: false })).toContain('Đã lưu');
    expect(html({ saved: false, dirty: true, failed: false })).toContain('Có thay đổi chưa lưu');
    expect(html({ saved: false, dirty: false, failed: false })).toMatch(/><\/span>$/);
  });
});
