import { createElement } from 'react';
import { renderText as renderToStaticMarkup } from '../../lib/i18n/testing';
import { ScanGuide } from './ScanGuide';

describe('Khung hướng dẫn quét QR', () => {
  it('có tên cửa hàng, chữ đầu làm biểu tượng, ba bước và mã QR đọc được tên', () => {
    const html = renderToStaticMarkup(createElement(ScanGuide, { name: 'nhà xe thử', url: 'https://a.vn/?merchantId=1', status: 'Đang dùng phiên bản 3.' }));

    expect(html).toContain('>nhà xe thử</h2>');
    expect(html).toContain('>Đang dùng phiên bản 3.</p>');
    expect(html).toContain('>N</span>');
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Mã QR mở bản web của nhà xe thử"');
  });
});
