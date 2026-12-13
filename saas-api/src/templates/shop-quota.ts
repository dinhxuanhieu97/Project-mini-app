import type { PoolClient } from 'pg';

/**
 * Số cửa hàng tài khoản đang làm chủ và mức gói cho phép (`null` = không giới hạn). Cửa hàng đã xóa không tính.
 * Khóa theo người dùng đến hết giao dịch để hai request song song không cùng lọt qua mức.
 */
export async function shopQuota(c: PoolClient, userId: string): Promise<{ owned: number; limit: number | null }> {
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`shops:${userId}`]);
  const r = await c.query<{ owned: number; limit: number | null }>(
    `SELECT (SELECT count(*)::int FROM merchant_members mm JOIN merchants m ON m.id = mm.merchant_id
              WHERE mm.user_id = u.id AND mm.role = 'OWNER' AND m.status <> 'deleted') AS owned,
            (p.limits->>'shops')::int AS "limit"
     FROM users u JOIN plans p ON p.key = u.plan_key WHERE u.id = $1`,
    [userId],
  );
  return r.rows[0] ?? { owned: 0, limit: null };
}
