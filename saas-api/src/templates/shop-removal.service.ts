import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { DeleteShopInput, SHOP_RESTORE_DAYS, sameShopName, type DeletedShop, type PurgedShop } from '@saas/schema';
import type { PoolClient } from 'pg';
import { AuthService, type AuthOptions } from '../auth/auth.service';
import { ApiError, badRequest, notFound } from '../common/errors';
import { DbService } from '../db/db.service';
import { AUTH_OPTIONS } from '../tokens';
import { ShopPurgeService } from './shop-purge.service';
import { shopQuota } from './shop-quota';

const DAY = 86_400_000;

/** Chủ shop xóa (ngừng và ẩn) rồi khôi phục cửa hàng (S170), hoặc xóa hẳn dữ liệu (S176). */
@Injectable()
export class ShopRemovalService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly purger: ShopPurgeService,
    @Inject(AUTH_OPTIONS) private readonly opts: AuthOptions,
  ) {}

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  /** Mốc sớm nhất còn khôi phục được. */
  private since(): Date {
    return new Date(this.now().getTime() - SHOP_RESTORE_DAYS * DAY);
  }

  private view(r: { id: string; name: string; deleted_at: Date }): DeletedShop {
    return {
      id: r.id,
      name: r.name,
      deletedAt: r.deleted_at.toISOString(),
      restoreUntil: new Date(r.deleted_at.getTime() + SHOP_RESTORE_DAYS * DAY).toISOString(),
    };
  }

  /** Cửa hàng đã xóa mà người này làm chủ và còn khôi phục được. */
  list(userId: string): Promise<DeletedShop[]> {
    return this.db.withContext({ userId }, async (c) => {
      const r = await c.query(
        `SELECT m.id, m.name, m.deleted_at FROM merchants m
         JOIN merchant_members mm ON mm.merchant_id = m.id
         WHERE mm.user_id = $1 AND mm.role = 'OWNER' AND m.status = 'deleted' AND m.purged_at IS NULL AND m.deleted_at > $2
         ORDER BY m.deleted_at DESC`,
        [userId, this.since()],
      );
      return r.rows.map((row) => this.view(row));
    });
  }

  /** Guard đã kiểm: thành viên, vai trò OWNER, cửa hàng đang hoạt động. */
  async remove(userId: string, merchantId: string, body: unknown, ip: string): Promise<DeletedShop | PurgedShop> {
    const input = await this.confirm(userId, body);
    const result = await this.db.withContext({ merchantId, userId }, async (c) => {
      const name = await this.checkName(c, merchantId, input.name);
      const at = this.now();
      const done = await c.query('SELECT delete_shop($1) AS ok', [at]);
      if (!done.rows[0].ok) throw notFound('Không tìm thấy cửa hàng');
      await this.log(c, userId, merchantId, 'shop_deleted', ip);
      if (!input.permanent) return this.view({ id: merchantId, name, deleted_at: at });
      return this.purgeInTx(c, userId, merchantId, name, ip);
    });
    if ('purged' in result) await this.purger.discardFiles(merchantId);
    return result;
  }

  /** Xóa hẳn một cửa hàng đã xóa. Không đi qua @MerchantRoles: hàm purge_shop tự kiểm người gọi là OWNER. */
  async purge(userId: string, merchantId: string, body: unknown, ip: string): Promise<PurgedShop> {
    const input = await this.confirm(userId, body);
    const result = await this.db.withContext({ merchantId, userId }, async (c) => {
      const found = await c.query(
        `SELECT 1 FROM merchants m JOIN merchant_members mm ON mm.merchant_id = m.id
         WHERE m.id = $1 AND mm.user_id = $2 AND mm.role = 'OWNER' AND m.status = 'deleted' AND m.purged_at IS NULL`,
        [merchantId, userId],
      );
      if (!found.rowCount) throw notFound('Không tìm thấy cửa hàng đã xóa');
      return this.purgeInTx(c, userId, merchantId, await this.checkName(c, merchantId, input.name), ip);
    });
    await this.purger.discardFiles(merchantId);
    return result;
  }

  private async confirm(userId: string, body: unknown) {
    const r = DeleteShopInput.safeParse(body);
    if (!r.success) throw badRequest('Nhập tên cửa hàng và mật khẩu');
    await this.auth.confirmPassword(userId, r.data.password);
    return r.data;
  }

  /** Trả tên thật của cửa hàng nếu người dùng gõ đúng. */
  private async checkName(c: PoolClient, merchantId: string, typed: string): Promise<string> {
    const shop = (await c.query('SELECT name FROM merchants WHERE id = $1', [merchantId])).rows[0];
    if (!shop || !sameShopName(typed, shop.name)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'SHOP_NAME_MISMATCH', 'Tên cửa hàng chưa đúng. Gõ đúng tên đang hiện ở trên, có dấu.');
    }
    return shop.name;
  }

  private async purgeInTx(c: PoolClient, userId: string, merchantId: string, name: string, ip: string): Promise<PurgedShop> {
    // Ghi nhật ký trước: xóa xong thì người này không còn là thành viên.
    await this.log(c, userId, merchantId, 'shop_purged', ip);
    const done = await c.query('SELECT purge_shop() AS ok');
    if (!done.rows[0].ok) throw notFound('Không tìm thấy cửa hàng đã xóa');
    return { id: merchantId, name, purged: true };
  }

  /** Không đi qua @MerchantRoles (cửa hàng đang xóa): hàm restore_shop tự kiểm người gọi là OWNER. */
  restore(userId: string, merchantId: string, ip: string): Promise<{ id: string }> {
    return this.db.withContext({ merchantId, userId }, async (c) => {
      // Đọc trước khi khôi phục vì restore_shop xóa mốc này.
      const deletedAt = (await c.query('SELECT deleted_at FROM merchants WHERE id = $1', [merchantId])).rows[0]?.deleted_at ?? null;
      const done = await c.query('SELECT restore_shop($1) AS ok', [this.since()]);
      if (!done.rows[0].ok) throw notFound('Không tìm thấy cửa hàng đã xóa, hoặc đã quá hạn khôi phục');
      // Đếm sau khi khôi phục; lỗi thì hủy cả giao dịch. Tài khoản đang vượt mức (có cửa hàng từ trước)
      // vẫn lấy lại được cái lỡ xóa, miễn là chưa tạo cửa hàng khác sau đó để thế vào.
      const { owned, limit } = await shopQuota(c, userId);
      if (limit !== null && owned > limit && (await this.createdSince(c, userId, merchantId, deletedAt))) {
        throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'SHOP_LIMIT', `Gói của bạn cho tối đa ${limit} cửa hàng và bạn đã tạo cửa hàng khác sau khi xóa. Xóa bớt một cửa hàng rồi khôi phục.`);
      }
      // Đang có cửa hàng khác được xuất bản thì cửa hàng vừa lấy lại về bản nháp, không tự chiếm chỗ (S318).
      if ((await c.query('SELECT 1 FROM other_published_shops()')).rowCount) {
        await c.query('UPDATE apps SET published_release_id = NULL WHERE merchant_id = $1', [merchantId]);
      }
      await this.log(c, userId, merchantId, 'shop_restored', ip);
      return { id: merchantId };
    });
  }

  private async createdSince(c: PoolClient, userId: string, restored: string, since: Date): Promise<boolean> {
    const r = await c.query(
      `SELECT 1 FROM merchant_members mm JOIN merchants m ON m.id = mm.merchant_id
       WHERE mm.user_id = $1 AND mm.role = 'OWNER' AND m.status <> 'deleted' AND m.id <> $2 AND now() - m.created_at < $3::timestamptz - $4::timestamptz LIMIT 1`,
      // created_at theo giờ DB, mốc xóa theo giờ ứng dụng: so "cách đây bao lâu" ở mỗi bên để không lệ thuộc đồng hồ.
      [userId, restored, this.now(), since],
    );
    return !!r.rowCount;
  }

  private log(c: PoolClient, userId: string, merchantId: string, action: string, ip: string) {
    return c.query('INSERT INTO security_events (user_id, merchant_id, action, ip) VALUES ($1, $2, $3, $4)', [userId, merchantId, action, ip.slice(0, 64)]);
  }
}
