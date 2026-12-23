import { createElement } from 'react';
import { renderText as renderToStaticMarkup } from '../../lib/i18n/testing';
import { ScanPanel } from './ScanPanel';
import { ShowcaseStage } from './ShowcaseStage';

describe('Ô xem trên điện thoại (S336)', () => {
  const html = renderToStaticMarkup(
    createElement(ScanPanel, { url: 'https://app.test/?mau=spa', label: 'Mã QR xem mẫu Spa', openLabel: 'Mở bản xem mẫu', note: 'Quét để xem.', touchNote: 'Bấm để xem.' }),
  );

  it('có mã QR mang nhãn, lời dẫn quét bằng Zalo và link mở thẳng', () => {
    expect(html).toContain('aria-label="Mã QR xem mẫu Spa"');
    expect(html).toContain('Quét bằng ứng dụng Zalo');
    expect(html).toContain('Quét để xem.');
    expect(html).toContain('Bấm để xem.');
    expect(html).toContain('href="https://app.test/?mau=spa"');
    expect(html).toContain('rel="noreferrer"');
  });
});

describe('Khung trưng bày', () => {
  it('có ảnh nền khi truyền vào, không có thì chỉ dùng màu', () => {
    const withBg = renderToStaticMarkup(createElement(ShowcaseStage, { backdropUrl: 'https://img.test/a.jpg', tone: { primary: '#123456', background: '#fafafa' }, children: 'X' }));
    expect(withBg).toContain('showcase__bg');
    expect(withBg).toContain('--show-tc:#123456');
    expect(renderToStaticMarkup(createElement(ShowcaseStage, { children: 'X' }))).not.toContain('showcase__bg');
  });
});
