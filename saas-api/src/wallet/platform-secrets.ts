import { Client } from 'pg';
import { hashWebhookKey } from '../payments/sepay';

/** Chỉ đồng bộ khóa từ env khi chưa từng quản lý tài khoản trong bảng, kể cả khi env trống. */
export async function syncPlatformSecrets(adminUrl: string, webhookKey: string | null): Promise<void> {
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(590,1)');
    if ((await c.query('SELECT 1 FROM platform_bank_accounts LIMIT 1')).rowCount) {
      await c.query('COMMIT');
      return;
    }
    if (webhookKey) {
      await c.query(
        `INSERT INTO platform_secrets (name, value_hash) VALUES ('sepay_platform_webhook', $1)
         ON CONFLICT (name) DO UPDATE SET value_hash = EXCLUDED.value_hash, webhook_key_enc = NULL, updated_at = now()`,
        [hashWebhookKey(webhookKey)],
      );
    } else await c.query(`DELETE FROM platform_secrets WHERE name = 'sepay_platform_webhook'`);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}
