import { draftOf, readDraft } from './login-draft';

describe('chữ gõ dở ở trang đăng nhập', () => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ email: 'lan@example.com', name: 'Lan', shopName: 'Luna', password: 'bi-mat-123', otp: '123456' })) form.set(k, v);

  it('giữ chế độ, email, tên; không giữ mật khẩu và mã xác thực', () => {
    const raw = JSON.stringify(draftOf('register', false, form));
    expect(raw).not.toMatch(/bi-mat-123|123456/);
    expect(readDraft(raw)).toEqual({ mode: 'register', remember: false, email: 'lan@example.com', name: 'Lan', shopName: 'Luna' });
  });

  it('không có hoặc hỏng thì bỏ qua', () => {
    for (const raw of [null, '', '{', 'null', '3']) expect(readDraft(raw)).toBeUndefined();
    expect(readDraft('{"mode":"x","email":5}')).toEqual({ mode: 'login', remember: true, email: '', name: '', shopName: '' });
  });
});
