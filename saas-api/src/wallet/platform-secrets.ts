import { Client } from 'pg';
import { hashWebhookKey } from '../payments/sepay';

/** Ghi dạng băm của khóa webhook SePay nền tảng vào DB (quyền quản trị). null = xóa, tắt nạp ví. */
export async function syncPlatformSecrets(adminUrl: string, webhookKey: string | null): Promise<void> {
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try {
    if (webhookKey) {
      await c.query(
        `INSERT INTO platform_secrets (name, value_hash) VALUES ('sepay_platform_webhook', $1)
         ON CONFLICT (name) DO UPDATE SET value_hash = EXCLUDED.value_hash, updated_at = now()`,
        [hashWebhookKey(webhookKey)],
      );
    } else await c.query(`DELETE FROM platform_secrets WHERE name = 'sepay_platform_webhook'`);
  } finally {
    await c.end();
  }
}
