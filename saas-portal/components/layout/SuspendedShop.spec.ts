import { createElement } from 'react';
import { renderText } from '../../lib/i18n/testing';
import { SuspendedShop } from './SuspendedShop';

describe('cửa hàng tạm ngưng', () => {
  const reload = jest.fn();
  const salesInfo = { support: { hotline: '0901234567', zalo: '0901234567', email: 'help@example.com' } };

  it('chủ cửa hàng thấy lý do và các cách liên hệ', () => {
    const html = renderText(createElement(SuspendedShop, { owner: true, reason: 'Cần xác minh', reload, salesInfo }));
    expect(html).toContain('Lý do: Cần xác minh');
    expect(html).toContain('tel:0901234567');
    expect(html).toContain('https://zalo.me/0901234567');
    expect(html).toContain('mailto:help@example.com');
    expect(html).not.toContain('xem thư');
  });

  it('hướng dẫn thành viên hỏi chủ cửa hàng khi không có lý do', () => {
    const html = renderText(createElement(SuspendedShop, { owner: false, reload, salesInfo }));
    expect(html).toContain('Hãy hỏi chủ cửa hàng');
    expect(html).toContain('Tải lại');
    expect(html).toContain('Dữ liệu của cửa hàng vẫn còn nguyên');
  });

  it('thiếu liên hệ thì hướng dẫn xem thư, chủ cửa hàng không bị nhắc hỏi chính mình', () => {
    const html = renderText(createElement(SuspendedShop, { owner: true, reload, salesInfo: null }));
    expect(html).toContain('xem thư đã gửi cho chủ cửa hàng');
    expect(html).not.toContain('Hãy hỏi');
    expect(html).not.toContain('href=');
  });
});
