/**
 * Nội dung chờ xuất bản khi đổi mẫu (S169, BR-043). Gọi trong transaction của shop, RLS giới hạn theo shop.
 * Khách chỉ thấy cột `visible`; bản xem trước đọc thêm `staged`.
 */
import type { StagedCounts } from '@saas/schema';
import type { PoolClient } from 'pg';

const IS_DEMO = `staged IN ('add', 'add_hidden')`;

/** Bỏ qua hàng demo chờ xuất bản (nhập, xuất CSV). */
export const NOT_DEMO = `(staged IS NULL OR staged = 'remove')`;

/** Danh mục `alias` che các mục bên trong ở bản xem trước. Danh mục sắp gỡ thì không che: mục còn lại thành chưa phân loại. */
const hides = (alias: string) => `(NOT ${alias}.visible AND ${alias}.staged IS DISTINCT FROM 'add' AND ${alias}.staged IS DISTINCT FROM 'remove')`;

/** Như `SHOWN` nhưng theo bản nháp: có hàng demo, không có hàng sắp gỡ. */
export const DRAFT_SHOWN = `((i.visible AND i.staged IS DISTINCT FROM 'remove') OR i.staged = 'add') AND NOT EXISTS (
  SELECT 1 FROM content_items p LEFT JOIN content_items g ON g.id = p.parent_id
  WHERE p.id = i.parent_id AND p.staged IS DISTINCT FROM 'remove' AND (${hides('p')} OR (g.id IS NOT NULL AND ${hides('g')})))`;

export async function stagedCounts(c: PoolClient): Promise<StagedCounts> {
  const r = await c.query(`SELECT (count(*) FILTER (WHERE ${IS_DEMO}))::int AS add, (count(*) FILTER (WHERE staged = 'remove'))::int AS remove FROM content_items WHERE staged IS NOT NULL`);
  return r.rows[0];
}

/** Đánh dấu gỡ mọi nội dung đang có. Khách vẫn thấy cho tới khi xuất bản. */
export async function stageRemoval(c: PoolClient): Promise<void> {
  await c.query("UPDATE content_items SET staged = 'remove' WHERE trashed_at IS NULL AND staged IS NULL");
}

/** Bỏ thay đổi đang chờ: xóa hàng demo, giữ lại hàng cũ. Trả về ảnh đã xóa khỏi DB để nơi gọi xóa file sau khi chốt. */
export async function discardStaged(c: PoolClient): Promise<string[]> {
  // Chỉ xóa ảnh chép từ mẫu (ghi cùng transaction nên trùng thời điểm tạo); ảnh chủ shop tự tải lên thì giữ.
  const images = await c.query(`SELECT DISTINCT md.id FROM content_items i JOIN media md ON md.created_at = i.created_at WHERE i.${IS_DEMO}`);
  await dropItems(c, IS_DEMO);
  await c.query("UPDATE content_items SET staged = NULL WHERE staged = 'remove'");
  return images.rows.map((r) => r.id as string);
}

/** Áp vào bản khách dùng khi xuất bản: hiện hàng demo, sản phẩm cũ vào thùng rác, nội dung cũ khác xóa hẳn. Trả về ảnh của mục đã xóa. */
export async function applyStaged(c: PoolClient): Promise<string[]> {
  const images = await c.query("SELECT DISTINCT image_id FROM content_items WHERE staged = 'remove' AND kind <> 'product' AND image_id IS NOT NULL");
  await c.query("UPDATE content_items SET visible = false, staged = NULL, trashed_at = now() WHERE staged = 'remove' AND kind = 'product'");
  await dropItems(c, "staged = 'remove'");
  await c.query("UPDATE content_items SET visible = (staged = 'add'), staged = NULL WHERE staged IS NOT NULL");
  return images.rows.map((r) => r.image_id as string);
}

/** Xóa mục; hàng còn lại đang nằm trong danh mục bị xóa thì thành chưa phân loại. */
async function dropItems(c: PoolClient, where: string): Promise<void> {
  await c.query(`UPDATE content_items SET parent_id = NULL WHERE parent_id IN (SELECT id FROM content_items WHERE ${where})`);
  await c.query(`DELETE FROM content_items WHERE ${where}`);
}
