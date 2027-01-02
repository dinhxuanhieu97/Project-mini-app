import { createElement } from 'react';
import { AppConfig, defaultAppConfig } from '@saas/schema';
import { renderText } from '../../../lib/i18n/testing';
import { ThemeEditor } from './Settings';

jest.mock('./ShopLogoField', () => ({ ShopLogoField: () => null }));
it('Màu sắc không còn nhóm tính năng hoặc công tắc chat', () => {
  const config = AppConfig.parse(defaultAppConfig('Tiệm hoa'));
  config.features.miniChat = true;
  const html = renderText(createElement(ThemeEditor, { config, disabled: false, onChange: jest.fn() }));
  expect(html).not.toContain('Chat với shop');
  expect(html).not.toContain('Tính năng đi kèm');
  expect(html).not.toContain('type="checkbox"');
});
it('chỉ giữ ô tắt miniGame đã bật để không kẹt xuất bản', () => {
  const config = AppConfig.parse(defaultAppConfig('Tiệm hoa'));
  config.features.miniGame = true;
  const html = renderText(createElement(ThemeEditor, { config, disabled: false, onChange: jest.fn() }));
  expect(html).toContain('type="checkbox"');
  expect(html).toContain('checked');
  expect(html).not.toContain('Chat với shop');
});
