import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { ContinueLogin } from './ContinueLogin';
import { LoginForm } from './LoginForm';

it('đang hỏi phiên vẫn giữ ô đăng nhập và hiện trạng thái chờ thay logo', () => {
  const login = renderText(createElement(LoginForm, { providers: ['google', 'facebook'] }));
  expect(login).toContain('auth--checking');
  expect(login).toContain('role="status"');
  expect(login).toContain('name="email"');
  expect(login).toContain('name="password"');
  expect(login).toContain('Google');
  expect(login).toContain('Facebook');
  for (const html of [login, renderText(createElement(ContinueLogin))]) {
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).not.toContain('product-brand');
  }
});
