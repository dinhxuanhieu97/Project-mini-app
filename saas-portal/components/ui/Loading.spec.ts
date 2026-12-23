import { createElement } from 'react';
import { renderText } from '../../lib/i18n/testing';
import { Loading } from './Loading';

const count = (html: string, name: string) => html.split(name).length - 1;

describe('Khung chờ', () => {
  it('báo đang tải cho trình đọc màn hình và ẩn các vạch trang trí', () => {
    const html = renderText(createElement(Loading, { count: 3 }));
    expect(html).toContain('role="status"');
    expect(html).toContain('Đang tải');
    expect(count(html, 'class="loading__row ')).toBe(3);
    expect(count(html, 'aria-hidden="true"')).toBe(3);
  });

  it('dùng câu riêng của trang khi có', () => {
    expect(renderText(createElement(Loading, { label: 'Đang tải đơn hàng' }))).toContain('Đang tải đơn hàng');
  });

  it('giữ chỗ đúng số ô và một ô cao của form', () => {
    const html = renderText(createElement(Loading, { shape: 'fields', count: 6, tall: 2 }));
    expect(count(html, 'loading__label')).toBe(6);
    expect(count(html, 'loading__box--tall')).toBe(1);
  });
});
