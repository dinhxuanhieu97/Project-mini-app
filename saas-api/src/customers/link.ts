import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';

/**
 * Tìm hoặc tạo khách theo số điện thoại, trong cùng giao dịch với đơn hoặc lịch: đơn không ghi được thì khách
 * cũng không còn. Ràng buộc UNIQUE (merchant_id, phone) bảo đảm hai đơn gửi cùng lúc chỉ ra một khách.
 * Tên lấy theo lần mới nhất. Gọi ngay trước khi ghi đơn, lịch để giữ khóa dòng khách ngắn nhất.
 */
export async function customerFor(c: PoolClient, merchantId: string, who: { name: string; phone: string }): Promise<string> {
  const r = await c.query<{ id: string }>(
    `INSERT INTO customers (id, merchant_id, phone, name) VALUES ($1, $2, $3, $4)
     ON CONFLICT (merchant_id, phone) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [uuidv7(), merchantId, who.phone, who.name],
  );
  return r.rows[0]!.id;
}
