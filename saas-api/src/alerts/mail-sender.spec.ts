import { createServer, type AddressInfo } from 'node:net';
import { createTransport } from 'nodemailer';
import { SmtpMailSender, isPrivateAddress, senderOf, smtpErrorMessage, transportOptions } from './mail-sender';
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

/** Máy chủ SMTP giả ở localhost, không TLS; `ehlo` là câu trả lời cho EHLO. */
async function withSmtp(ehlo: string, run: (send: () => Promise<unknown>, received: string[]) => Promise<void>) {
  const received: string[] = [];
  const server = createServer((s) => {
    let inData = false;
    s.on('error', () => undefined);
    s.write('220 test\r\n');
    s.on('data', (d) => {
      const text = d.toString();
      received.push(text);
      if (inData) {
        if (text.endsWith('\r\n.\r\n')) (inData = false), s.write('250 ok\r\n');
      } else if (/^EHLO/.test(text)) s.write(ehlo);
      else if (/^AUTH/.test(text)) s.write('235 ok\r\n');
      else if (/^DATA/.test(text)) (inData = true), s.write('354 go\r\n');
      else s.write('250 ok\r\n');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const config = { host: 'smtp.example.com', port: 587 as const, user: 'shop@example.com', password: 'x', fromName: 'Phở Hà Nội' };
  const transport = createTransport({ ...transportOptions(config, '127.0.0.1'), port: (server.address() as AddressInfo).port, requireTLS: false });
  try {
    await run(() => transport.sendMail({ from: senderOf(config), to: ['khach@example.com'], subject: 'Đơn mới', text: 'Có đơn' }), received);
  } finally {
    transport.close();
    server.close();
  }
}

describe('nói chuyện với máy chủ SMTP', () => {
  it('gửi đủ người gửi, người nhận, tiêu đề tiếng Việt', () =>
    withSmtp('250-test\r\n250 AUTH PLAIN\r\n', async (send, received) => {
      await send();
      const all = received.join('');
      expect(all).toContain('MAIL FROM:<shop@example.com>');
      expect(all).toContain('RCPT TO:<khach@example.com>');
      expect(all).toMatch(/Subject: =\?UTF-8\?/);
    }));

  it('câu trả lời dài bất thường không làm đứng tiến trình', () =>
    withSmtp(`250-test\r\n250-AUTH${' '.repeat(2000)}x\r\n250 ok\r\n`, async (send) => {
      const start = Date.now();
      await send().catch(() => undefined);
      expect(Date.now() - start).toBeLessThan(2000);
    }));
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

