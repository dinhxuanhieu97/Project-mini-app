import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';

export const DB_URL = Symbol('DB_URL');

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool: Pool;

  constructor(url: string) {
    this.pool = new Pool({ connectionString: url, max: 10 });
  }

  /**
   * Chạy fn trong một transaction với app.merchant_id = merchantId.
   * set_config(..., true) chỉ có hiệu lực trong transaction nên không rò sang request khác
   * khi kết nối được trả về pool.
   */
  withMerchant<T>(merchantId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
    return this.withContext({ merchantId }, fn);
  }

  /** Chỉ module platform được mở ngữ cảnh này. */
  withPlatform<T>(userId: string, ip: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
    return this.withContext({ userId }, async (c) => {
      await c.query("SELECT set_config('app.platform','on',true), set_config('app.ip',$1,true)", [ip]);
      return fn(c);
    });
  }

  /** Transaction với ngữ cảnh RLS: app.merchant_id và/hoặc app.user_id (rỗng = không đặt). */
  async withContext<T>(ctx: { merchantId?: string; userId?: string }, fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.merchant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.platform','off',true), set_config('app.ip','',true)`,
        [ctx.merchantId ?? '', ctx.userId ?? ''],
      );
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
