import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { MiniChatOptions } from './MiniChat';

const view = (canEdit: boolean, isManager: boolean, extra = {}) => renderText(createElement(MiniChatOptions, {
  enabled: false, hasOa: false, canEdit, isManager, busy: false, onChange: jest.fn(), ...extra,
}));
it.each(['OWNER', 'ADMIN'])('%s đổi được công tắc khi gói còn hạn', () => {
  const html = view(true, true);
  expect(html).toContain('role="switch"');
  expect(html).not.toContain('disabled');
  expect(html).toContain('aria-checked="false"');
});
it('STAFF chỉ xem được', () => {
  expect(view(false, false)).toContain('disabled');
  expect(view(false, false)).toContain('chỉ có quyền xem');
});
it('gói khóa và đang lưu đều khóa công tắc', () => {
  expect(view(false, true)).toContain('disabled');
  expect(view(false, true)).toContain('kiểm tra gói');
  expect(view(true, true, { busy: true })).toContain('disabled');
});
it('hiện mã OA, lối nhập mã, nhắc xuất bản và nơi trả lời khách', () => {
  const html = view(true, true);
  for (const text of ['Nhập mã Zalo OA', 'Chưa nhập mã', 'Bạn trả lời khách trong Zalo OA', 'Khách chưa thấy', 'href="/profile"', 'href="/builder"']) expect(html).toContain(text);
  const ready = view(true, true, { enabled: true, hasOa: true });
  expect(ready).toContain('Đã nhập mã Zalo OA');
  expect(ready).toContain('aria-checked="true"');
});
it.each(['en', 'zh-CN'] as const)('có lời hướng dẫn bằng %s', locale => {
  const html = renderText(createElement(MiniChatOptions, { enabled: true, hasOa: false, canEdit: true, isManager: true, busy: false, onChange: jest.fn() }), locale);
  expect(html).not.toContain('profile.miniChat');
  expect(html).toContain('Zalo OA');
  expect(html).not.toContain('Khách chưa thấy');
});
