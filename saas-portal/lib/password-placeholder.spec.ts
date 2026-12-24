import { passwordPlaceholder, VERIFIED_MASK } from './password-placeholder';

describe('chữ mờ của ô mật khẩu xác nhận', () => {
  it('đã xác thực thì hiện 11 dấu sao, chưa thì giữ câu hướng dẫn', () => {
    expect(passwordPlaceholder(true, 'Nhập mật khẩu đăng nhập')).toBe(VERIFIED_MASK);
    expect(VERIFIED_MASK).toBe('*'.repeat(11));
    expect(passwordPlaceholder(false, 'Nhập mật khẩu đăng nhập')).toBe('Nhập mật khẩu đăng nhập');
    expect(passwordPlaceholder(undefined, undefined)).toBeUndefined();
  });
});
