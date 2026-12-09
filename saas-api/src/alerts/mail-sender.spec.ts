import { SmtpMailSender, isPrivateAddress, senderOf, smtpErrorMessage } from './mail-sender';
import { SecretBox } from './secret-box';

describe('gửi mail', () => {
  it('chặn địa chỉ nội bộ', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.2', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ['8.8.8.8', '1.1.1.1']) expect(isPrivateAddress(ip)).toBe(false);
  });

  it('không nối tới máy chủ phân giải ra địa chỉ nội bộ', async () => {
    const send = new SmtpMailSender().send({ host: 'localhost', port: 465, user: 'a@example.com', password: 'x', fromName: null }, { to: ['b@example.com'], subject: 's', text: 't' });
    await expect(send).rejects.toThrow('Không kết nối được máy chủ localhost.');
  });

  it('lỗi đăng nhập SMTP thành câu dễ hiểu', () => {
    expect(smtpErrorMessage({ code: 'EAUTH' })).toContain('mật khẩu ứng dụng');
  });

  it('mã hóa rồi mở được; khóa khác thì không', () => {
    const sealed = new SecretBox('k'.repeat(32)).seal('bi-mat-smtp');
    expect(sealed).not.toContain('bi-mat');
    expect(new SecretBox('k'.repeat(32)).open(sealed)).toBe('bi-mat-smtp');
    expect(() => new SecretBox('j'.repeat(32)).open(sealed)).toThrow();
  });
});

describe('senderOf', () => {
  const base = { host: 'h', port: 587 as const, user: '9abc01@smtp-brevo.com', password: 'x', fromName: 'Mini App Portal' };
  it('có địa chỉ gửi riêng thì dùng địa chỉ đó, không lộ tên đăng nhập', () => {
    expect(senderOf({ ...base, fromAddress: 'no-reply@example.com' })).toEqual({ name: 'Mini App Portal', address: 'no-reply@example.com' });
  });
  it('không có thì dùng tên đăng nhập như trước (SMTP của shop)', () => {
    expect(senderOf({ ...base, user: 'shop@gmail.com', fromName: null })).toBe('shop@gmail.com');
  });
});

