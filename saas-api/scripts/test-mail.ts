/**
 * Gửi một thư thử bằng SMTP nền tảng (PLATFORM_SMTP_*), để kiểm cấu hình sau khi triển khai. Không in mật khẩu.
 *   pnpm test-mail <email người nhận>
 *   docker compose exec saas-api node dist/scripts/test-mail.js <email người nhận>
 */
import { config } from '../src/config';
import { SmtpMailSender, senderOf } from '../src/alerts/mail-sender';

async function main() {
  const to = process.argv[2];
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('Cách dùng: test-mail <email người nhận>');
  const smtp = config.platformSmtp;
  if (!smtp || smtp.host === 'log.local') throw new Error('Chưa đặt PLATFORM_SMTP_HOST');
  const from = senderOf(smtp);
  console.log(`Gửi qua ${smtp.host}:${smtp.port}, đăng nhập ${smtp.user}, người gửi ${typeof from === 'string' ? from : `${from.name} <${from.address}>`}`);
  await new SmtpMailSender().send(smtp, {
    to: [to],
    subject: 'Thư thử từ Mini App Portal',
    text: `Nếu bạn đọc được thư này thì SMTP nền tảng đã chạy.\nGửi lúc ${new Date().toISOString()}.`,
  });
  console.log(`Đã gửi tới ${to}`);
}

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
