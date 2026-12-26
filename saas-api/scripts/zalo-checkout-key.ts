/**
 * Lưu Private key của Zalo Checkout SDK cho app chung, mã hóa bằng SECRET_KEY. Chạy bằng quyền quản trị DB.
 *   pnpm zalo-checkout-key <Mini App ID> <Zalo App ID>   hỏi khóa, không hiện chữ đang gõ
 *   pnpm zalo-checkout-key --remove                      xóa khóa
 * API đang chạy nhận khóa mới trong vòng một phút.
 */
import { Client } from 'pg';
import { SecretBox } from '../src/alerts/secret-box';
import { adminUrl, config } from '../src/config';

async function run(url: string, sql: string, args: unknown[] = []): Promise<number> {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(sql, args)).rowCount ?? 0;
  } finally {
    await c.end();
  }
}

export async function saveCheckoutKey(url: string, secretKey: string, ids: { miniAppId: string; zaloAppId: string }, key: string): Promise<void> {
  if (!/^\d{5,25}$/.test(ids.miniAppId) || !/^\d{5,25}$/.test(ids.zaloAppId)) throw new Error('Mini App ID và Zalo App ID là dãy số');
  if (ids.miniAppId === ids.zaloAppId) throw new Error('Mini App ID và Zalo App ID là hai số khác nhau, xem ở trang quản lý Mini App');
  if (!/^\S{8,200}$/.test(key)) throw new Error('Khóa trống, quá ngắn hoặc có khoảng trắng. Chưa lưu.');
  await run(
    url,
    `INSERT INTO zalo_apps (mini_app_id, zalo_app_id, checkout_key_enc) VALUES ($1, $2, $3)
     ON CONFLICT ((true)) WHERE merchant_id IS NULL
     DO UPDATE SET mini_app_id = EXCLUDED.mini_app_id, zalo_app_id = EXCLUDED.zalo_app_id, checkout_key_enc = EXCLUDED.checkout_key_enc, updated_at = now()`,
    [ids.miniAppId, ids.zaloAppId, new SecretBox(secretKey, 'zalo-checkout-v1').seal(key)],
  );
}

/** Đọc một dòng mà không hiện chữ đang gõ. */
function askHidden(question: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) throw new Error('Chạy trong cửa sổ dòng lệnh để gõ khóa. Trên máy chủ dùng docker compose run, không dùng -T.');
  process.stdout.write(question);
  input.setRawMode(true);
  input.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let typed = '';
    const end = (fn: () => void) => {
      input.setRawMode(false);
      input.pause();
      input.off('data', onData);
      process.stdout.write('\n');
      fn();
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return end(() => resolve(typed.trim()));
        if (ch === '\u0003') return end(() => reject(new Error('Đã dừng, chưa lưu.')));
        if (ch === '\u007f' || ch === '\b') typed = typed.slice(0, -1);
        else typed += ch;
      }
    };
    input.on('data', onData);
  });
}

async function main() {
  const [miniAppId, zaloAppId] = process.argv.slice(2);
  if (miniAppId === '--remove') {
    const n = await run(adminUrl(), 'UPDATE zalo_apps SET checkout_key_enc = NULL, updated_at = now() WHERE merchant_id IS NULL');
    console.log(n ? 'Đã xóa khóa Zalo Checkout' : 'Chưa có khóa nào');
    return;
  }
  // Không nhận khóa ở tham số: tham số lưu lại trong lịch sử dòng lệnh.
  if (!miniAppId || !zaloAppId || process.argv.length > 4) throw new Error('Cách dùng: zalo-checkout-key <Mini App ID> <Zalo App ID> | --remove');
  await saveCheckoutKey(adminUrl(), config.secretKey, { miniAppId, zaloAppId }, await askHidden('Dán Private key rồi bấm Enter (không hiện chữ): '));
  console.log(`Đã lưu khóa Zalo Checkout cho Mini App ${miniAppId}`);
}

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
