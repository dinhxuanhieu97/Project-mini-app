import { adminUrl, config } from '../config';
import { syncPlatformSecrets } from '../wallet/platform-secrets';
import { migrate } from './migrate';

Promise.resolve()
  .then(() => migrate(adminUrl(), console.log))
  .then(async (a) => {
    console.log(a.length ? `Xong: ${a.length} migration` : 'Không có migration mới');
    // Khóa webhook nạp ví lưu dạng băm trong DB để chính hàm nạp tự kiểm.
    await syncPlatformSecrets(adminUrl(), config.platformBank?.webhookKey || null);
    console.log(config.platformBank ? 'Đã đồng bộ khóa webhook nạp ví' : 'Chưa cấu hình tài khoản nạp ví: tắt nạp');
  })
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
