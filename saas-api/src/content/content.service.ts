import { PreviewAccessService } from '../apps/preview-access.service';
import { HttpStatus, Injectable } from '@nestjs/common';
import { CONTENT_DATA, CONTENT_KINDS, ContentInput, ProductStatusInput, StockInput, type ConfigIssue, type ContentKind, type PublicContent, type PublicPost, type PublicProduct, type ShopProfile, type StockLevel } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { z } from 'zod';
import { ApiError, badRequest, notFound } from '../common/errors';
import { DbService } from '../db/db.service';
import { publicVoucher, runningVouchers } from '../vouchers/rule';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { lockStock, publicStock, readStock, saveStock } from '../stock/stock';
import { MediaService } from './media.service';
import { DRAFT_SHOWN } from './staged';

/** Số mục tối đa mỗi loại ở API công khai. Sản phẩm và danh mục trả đủ để trang danh mục lọc được; loại khác chỉ cần phần đầu. */
const PUBLIC_LIMIT: Record<ContentKind, number> = { banner: 50, service: 50, promotion: 50, post: 50, category: 200, product: 500, branch: 50 };

export function assertKind(value: unknown): ContentKind {
  if (!(CONTENT_KINDS as readonly unknown[]).includes(value)) throw notFound('Loại nội dung không tồn tại');
  return value as ContentKind;
}

function issues(err: z.ZodError, prefix: string[] = []): ConfigIssue[] {
  return err.issues.map((i) => ({
    path: [...prefix, ...i.path.filter((p): p is string | number => typeof p !== 'symbol')],
    message: i.message,
  }));
}

function parseItem(kind: ContentKind, body: unknown) {
  const base = ContentInput.safeParse(body);
  if (!base.success) throw badRequest('Nội dung không hợp lệ', issues(base.error));
  const data = CONTENT_DATA[kind].safeParse(base.data.data);
  if (!data.success) throw badRequest('Nội dung không hợp lệ', issues(data.error, ['data']));
  if (base.data.parentId && kind !== 'category' && kind !== 'product') {
    throw badRequest('Nội dung không hợp lệ', [{ path: ['parentId'], message: 'Loại nội dung này không có danh mục' }]);
  }
  if (base.data.stock && kind !== 'product') {
    throw badRequest('Nội dung không hợp lệ', [{ path: ['stock'], message: 'Chỉ sản phẩm mới theo dõi số lượng còn' }]);
  }
  return { ...base.data, data: data.data as Record<string, unknown> };
}

const parentError = (message: string) => badRequest('Nội dung không hợp lệ', [{ path: ['parentId'], message }]);

/** Kiểm tham chiếu trong cùng transaction (RLS đã giới hạn theo shop). */
async function checkRefs(c: PoolClient, merchantId: string, kind: ContentKind, item: ReturnType<typeof parseItem>, id?: string) {
  const gallery = (item.data.gallery as string[] | undefined) ?? [];
  if (gallery.length) {
    const unique = [...new Set(gallery)];
    const r = await c.query("SELECT count(*)::int AS n FROM media WHERE id = ANY($1::uuid[]) AND source = 'shop'", [unique]);
    if (r.rows[0].n !== unique.length) {
      throw badRequest('Ảnh không tồn tại', [{ path: ['data', 'gallery'], message: 'Ảnh không tồn tại trong cửa hàng' }]);
    }
  }
  // Khóa theo shop khi sửa cây danh mục, để hai request song song không tạo được 3 cấp hoặc vòng lặp.
  if (kind === 'category') await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`category:${merchantId}`]);
  if (!item.parentId) return;
  if (item.parentId === id) throw parentError('Danh mục không thể là cha của chính nó');
  const p = await c.query('SELECT kind, parent_id, staged FROM content_items WHERE id = $1', [item.parentId]);
  if (p.rows[0]?.kind !== 'category') throw parentError('Danh mục không tồn tại trong cửa hàng');
  if (id && ['add', 'add_hidden'].includes(p.rows[0].staged)) {
    // Khách chưa thấy danh mục này, chuyển hàng đang bán vào thì hàng biến mất khỏi bản đang chạy.
    const live = await c.query('SELECT 1 FROM content_items WHERE id = $1 AND visible', [id]);
    if (live.rowCount) throw parentError('Danh mục này đang chờ xuất bản. Xuất bản xong rồi chuyển hàng đang bán vào');
  }
  if (kind === 'category') {
    if (p.rows[0].parent_id) throw parentError('Danh mục chỉ có 2 cấp');
    if (id) {
      const kids = await c.query("SELECT 1 FROM content_items WHERE parent_id = $1 AND kind = 'category' LIMIT 1", [id]);
      if (kids.rowCount) throw parentError('Danh mục đang có danh mục con nên không thể làm danh mục con');
    }
  }
}

/** Lỗi FK ảnh: imageId không tồn tại trong shop này. */
function mapImageError(e: unknown): never {
  const err = e as { code?: string; constraint?: string };
  if (err.constraint === 'content_items_parent_fk') throw parentError('Danh mục không tồn tại trong cửa hàng');
  if (err.code === '23503') {
    throw badRequest('Ảnh không tồn tại', [{ path: ['imageId'], message: 'Ảnh không tồn tại trong cửa hàng' }]);
  }
  throw e;
}

/** Mục đang bật, và danh mục chứa nó (cùng danh mục ông) cũng đang bật. */
export const SHOWN = `i.visible AND NOT EXISTS (
  SELECT 1 FROM content_items p LEFT JOIN content_items g ON g.id = p.parent_id
  WHERE p.id = i.parent_id AND (NOT p.visible OR g.visible IS FALSE))`;

/** Mã xem thử đọc nội dung theo bản nháp. */
const shownFor = (preview: unknown) => (preview === undefined ? SHOWN : DRAFT_SHOWN);

/** Hàng demo chờ xuất bản giữ `visible = false`; bật tắt thì đổi giữa `add` và `add_hidden`, khách không thấy gì. */
const IS_DEMO = "coalesce(staged IN ('add', 'add_hidden'), false)";
const stagedAs = (visible: string) => `CASE WHEN ${IS_DEMO} THEN CASE WHEN ${visible} THEN 'add' ELSE 'add_hidden' END ELSE staged END`;

/** Public API chỉ phục vụ shop đang hoạt động và đã xuất bản. */
export async function assertLive(c: PoolClient, merchantId: string) {
  const live = await c.query(
    `SELECT 1 FROM merchants m JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
     WHERE m.id = $1 AND m.status = 'active' AND a.published_release_id IS NOT NULL`,
    [merchantId],
  );
  if (!live.rowCount) throw notFound('Cửa hàng chưa xuất bản hoặc không tồn tại');
}

const COLUMNS = 'id, kind, title, data, image_id, parent_id, sort_order, visible, staged, trashed_at, created_at, updated_at';

interface ContentView {
  id: string;
  kind: ContentKind;
  title: string;
  data: any;
  imageId: string | null;
  imageUrl: string | null;
  parentId: string | null;
  gallery: { id: string; url: string }[];
  sortOrder: number;
  /** Hàng demo chờ xuất bản: trạng thái sẽ có sau khi xuất bản. */
  visible: boolean;
  /** Chờ xuất bản sau khi đổi mẫu: `add` sẽ có, `remove` sẽ gỡ; null = không chờ. */
  staged: 'add' | 'remove' | null;
  /** Lúc vào thùng rác; null = không ở thùng rác. */
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Chỉ có ở sản phẩm; null = không theo dõi. */
  stock?: StockLevel[] | null;
}

@Injectable()
export class ContentService {
  constructor(
    private readonly db: DbService,
    private readonly media: MediaService,
    private readonly entitlements: EntitlementsService,
    private readonly previewAccess: PreviewAccessService,
  ) {}

  /** Kèm tồn kho cho sản phẩm; `stock` null = không theo dõi. */
  private async views(c: PoolClient, merchantId: string, kind: ContentKind, rows: any[]) {
    if (kind !== 'product') return rows.map((r) => this.view(merchantId, r));
    const stock = await readStock(c, rows.map((r) => ({ id: r.id, variants: r.data.variants })));
    return rows.map((r) => ({ ...this.view(merchantId, r), stock: stock.get(r.id) ?? null }));
  }

  private view(merchantId: string, r: any): ContentView {
    return {
      id: r.id,
      kind: r.kind as ContentKind,
      title: r.title,
      data: r.data,
      imageId: r.image_id as string | null,
      imageUrl: r.image_id ? this.media.url(merchantId, r.image_id) : null,
      parentId: r.parent_id as string | null,
      gallery: ((r.data.gallery as string[] | undefined) ?? []).map((id) => ({ id, url: this.media.url(merchantId, id) })),
      sortOrder: r.sort_order,
      visible: r.visible || r.staged === 'add',
      staged: r.staged === 'add_hidden' ? 'add' : r.staged,
      trashedAt: r.trashed_at ? new Date(r.trashed_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  /** Không gồm sản phẩm trong thùng rác. */
  list(merchantId: string, kind: ContentKind) {
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(`SELECT ${COLUMNS} FROM content_items WHERE kind = $1 AND trashed_at IS NULL ORDER BY sort_order, created_at, id`, [kind]);
      return this.views(c, merchantId, kind, r.rows);
    });
  }

  /** Sản phẩm trong thùng rác, mới bỏ vào đứng trước. */
  trash(merchantId: string) {
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(`SELECT ${COLUMNS} FROM content_items WHERE trashed_at IS NOT NULL ORDER BY trashed_at DESC, id`);
      return this.views(c, merchantId, 'product', r.rows);
    });
  }

  create(merchantId: string, kind: ContentKind, body: unknown) {
    const item = parseItem(kind, body);
    return this.db
      .withMerchant(merchantId, async (c) => {
        // Khóa dòng shop để hai lần thêm song song không cùng lọt qua hạn mức.
        await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
        await this.entitlements.assertRoom(c, `items.${kind}`);
        await checkRefs(c, merchantId, kind, item);
        const r = await c.query(
          `INSERT INTO content_items (id, merchant_id, kind, title, data, image_id, sort_order, visible, parent_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
          [uuidv7(), merchantId, kind, item.title, item.data, item.imageId, item.sortOrder, item.visible, item.parentId],
        );
        if (item.stock) await saveStock(c, merchantId, r.rows[0].id, r.rows[0].data.variants ?? [], item.stock);
        return (await this.views(c, merchantId, kind, r.rows))[0]!;
      })
      .catch(mapImageError);
  }

  update(merchantId: string, kind: ContentKind, id: string, body: unknown) {
    const item = parseItem(kind, body);
    return this.db
      .withMerchant(merchantId, async (c) => {
        await checkRefs(c, merchantId, kind, item, id);
        const r = await c.query(
          `UPDATE content_items SET title = $3, data = $4, image_id = $5, sort_order = $6, parent_id = $8,
             visible = $7 AND NOT ${IS_DEMO}, staged = ${stagedAs('$7')},
             updated_at = CASE WHEN ROW(title, data, image_id, sort_order, visible OR staged IS NOT DISTINCT FROM 'add', parent_id)
               IS DISTINCT FROM ROW($3, $4, $5, $6, $7, $8) THEN now() ELSE updated_at END
           WHERE id = $1 AND kind = $2 AND trashed_at IS NULL RETURNING ${COLUMNS}`,
          [id, kind, item.title, item.data, item.imageId, item.sortOrder, item.visible, item.parentId],
        );
        if (!r.rows[0]) throw notFound('Không tìm thấy nội dung');
        if (kind === 'product') await saveStock(c, merchantId, id, r.rows[0].data.variants ?? [], item.stock);
        return (await this.views(c, merchantId, kind, r.rows))[0]!;
      })
      .catch(mapImageError);
  }

  /** Sửa nhanh số còn từ danh sách, không đụng phần khác của sản phẩm. */
  setStock(merchantId: string, id: string, body: unknown) {
    const input = StockInput.safeParse(body);
    if (!input.success) throw badRequest('Số lượng không hợp lệ', issues(input.error, ['stock']));
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(`SELECT ${COLUMNS} FROM content_items WHERE id = $1 AND kind = 'product' AND trashed_at IS NULL FOR UPDATE`, [id]);
      if (!r.rows[0]) throw notFound('Không tìm thấy sản phẩm');
      await saveStock(c, merchantId, id, r.rows[0].data.variants ?? [], input.data);
      return (await this.views(c, merchantId, 'product', r.rows))[0]!;
    });
  }

  /** Đổi giữa đang bán, bản nháp và thùng rác; không đụng phần khác của sản phẩm. */
  setStatus(merchantId: string, id: string, body: unknown) {
    const input = ProductStatusInput.safeParse(body);
    if (!input.success) throw badRequest('Trạng thái sản phẩm không hợp lệ', issues(input.error));
    const { status } = input.data;
    return this.db.withMerchant(merchantId, async (c) => {
      // Cùng khóa với thêm sản phẩm: khôi phục cũng chiếm một chỗ trong hạn mức.
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      const cur = await c.query("SELECT trashed_at FROM content_items WHERE id = $1 AND kind = 'product' FOR UPDATE", [id]);
      if (!cur.rows[0]) throw notFound('Không tìm thấy sản phẩm');
      if (cur.rows[0].trashed_at && status !== 'trash') await this.entitlements.assertRoom(c, 'items.product');
      const r = await c.query(
        `UPDATE content_items SET visible = $2 AND NOT ${IS_DEMO}, staged = CASE WHEN $3 THEN NULL ELSE ${stagedAs('$2')} END, trashed_at = CASE WHEN $3 THEN COALESCE(trashed_at, now()) END,
           updated_at = CASE WHEN (visible OR staged IS NOT DISTINCT FROM 'add') IS DISTINCT FROM $2 OR (trashed_at IS NOT NULL) IS DISTINCT FROM $3 THEN now() ELSE updated_at END
         WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, status === 'published', status === 'trash'],
      );
      return (await this.views(c, merchantId, 'product', r.rows))[0]!;
    });
  }

  /** Xóa hẳn. Sản phẩm phải ở thùng rác trước, để bấm nhầm vẫn lấy lại được. */
  async remove(merchantId: string, kind: ContentKind, id: string): Promise<void> {
    await this.db
      .withMerchant(merchantId, async (c) => {
        if (kind === 'product') {
          const p = await c.query("SELECT trashed_at FROM content_items WHERE id = $1 AND kind = 'product' FOR UPDATE", [id]);
          if (p.rows[0] && !p.rows[0].trashed_at) throw new ApiError(HttpStatus.CONFLICT, 'NOT_IN_TRASH', 'Chuyển sản phẩm vào thùng rác trước khi xóa hẳn');
          await lockStock(c, id);
        }
        // Sản phẩm trong thùng rác không giữ chân danh mục; khôi phục thì thành chưa phân loại.
        if (kind === 'category') await c.query('UPDATE content_items SET parent_id = NULL WHERE parent_id = $1 AND trashed_at IS NOT NULL', [id]);
        const r = await c.query('DELETE FROM content_items WHERE id = $1 AND kind = $2', [id, kind]);
        if (!r.rowCount) throw notFound('Không tìm thấy nội dung');
      })
      .catch((e) => {
        if ((e as { constraint?: string }).constraint === 'content_items_parent_fk') {
          throw new ApiError(HttpStatus.CONFLICT, 'CATEGORY_IN_USE', 'Danh mục còn sản phẩm hoặc danh mục con. Chuyển chúng sang nơi khác rồi xóa.');
        }
        throw e;
      });
  }

  private async assertReadable(c: PoolClient, merchantId: string, preview: unknown) {
    if (preview === undefined) await assertLive(c, merchantId);
    else await this.previewAccess.readDraft(c, merchantId, preview);
  }

  /** Nội dung đang hiển thị của shop hoạt động, từ bản công khai hoặc mã xem thử. */
  publicContent(merchantId: string, preview?: unknown): Promise<PublicContent> {
    return this.db.withMerchant(merchantId, async (c) => {
      await this.assertReadable(c, merchantId, preview);
      const shown = shownFor(preview);

      const of = async (kind: ContentKind, order = 'sort_order, created_at, id') => {
        const r = await c.query(
          `SELECT id, title, data, image_id, parent_id, created_at FROM content_items i
           WHERE kind = $1 AND ${shown} ORDER BY ${order} LIMIT ${PUBLIC_LIMIT[kind]}`,
          [kind],
        );
        return r.rows.map((row) => ({
          id: row.id as string,
          title: row.title as string,
          data: row.data,
          parentId: row.parent_id as string | null,
          createdAt: new Date(row.created_at).toISOString(),
          ...(row.image_id ? { imageUrl: this.media.url(merchantId, row.image_id) } : {}),
        }));
      };
      const banners = await of('banner');
      const services = await of('service');
      const promotions = await of('promotion');
      const posts = await of('post', "sort_order, data->>'publishedAt' DESC, created_at DESC, id");
      const categories = await of('category');
      const products = await of('product');
      const stock = await readStock(c, products.map((p) => ({ id: p.id, variants: p.data.variants })));
      const branches = await of('branch');
      const { logoId, contactOnly, ...info } = ((await c.query('SELECT data FROM shop_profiles')).rows[0]?.data ?? {}) as ShopProfile;
      const profile = { ...info, ...(logoId ? { logoUrl: this.media.url(merchantId, logoId) } : {}) };
      const plain = <T extends { parentId: unknown; createdAt: unknown }>({ parentId: _p, createdAt: _c, ...x }: T) => x;

      return {
        profile,
        ...(contactOnly ? { contactOnly } : {}),
        vouchers: (await runningVouchers(c)).map(publicVoucher),
        branches: branches.map(plain).map(({ data, title, ...x }) => ({ ...x, name: title, ...data })),
        banners: banners.map(plain).map(({ data, ...x }) => ({ ...x, ...data })),
        services: services.map(plain).map(({ data, title, ...x }) => ({ ...x, name: title, ...data })),
        promotions: promotions.map(plain).map(({ data, ...x }) => ({ ...x, ...data })),
        news: posts.map(plain).map(({ data: { body: _body, ...data }, ...x }) => ({ ...x, ...data })),
        categories: categories.map(({ data: _d, title, parentId, createdAt: _c, ...x }) => ({ ...x, name: title, ...(parentId ? { parentId } : {}) })),
        products: products.map(({ data: { description: _desc, gallery: _g, ...data }, title, parentId, ...x }) => ({
          ...x,
          name: title,
          ...data,
          featured: !!data.featured,
          variants: data.variants ?? [],
          ...publicStock(stock.get(x.id)),
          ...(parentId ? { categoryId: parentId } : {}),
        })),
      };
    });
  }

  publicPost(merchantId: string, id: string, preview?: unknown): Promise<PublicPost> {
    return this.db.withMerchant(merchantId, async (c) => {
      await this.assertReadable(c, merchantId, preview);
      const r = await c.query(`SELECT title, data, image_id FROM content_items i WHERE id = $1 AND kind = 'post' AND ${shownFor(preview)}`, [id]);
      const row = r.rows[0];
      if (!row) throw notFound('Bài viết không còn hiển thị');
      return { id, title: row.title, ...row.data, ...(row.image_id ? { imageUrl: this.media.url(merchantId, row.image_id) } : {}) };
    });
  }

  publicProduct(merchantId: string, id: string, preview?: unknown): Promise<PublicProduct> {
    return this.db.withMerchant(merchantId, async (c) => {
      await this.assertReadable(c, merchantId, preview);
      const r = await c.query(
        `SELECT title, data, image_id, parent_id FROM content_items i WHERE id = $1 AND kind = 'product' AND ${shownFor(preview)}`,
        [id],
      );
      const row = r.rows[0];
      if (!row) throw notFound('Sản phẩm không còn bán');
      const { gallery = [], featured: _f, ...data } = row.data;
      const stock = await readStock(c, [{ id, variants: data.variants }]);
      return {
        id,
        name: row.title,
        ...data,
        variants: data.variants ?? [],
        ...publicStock(stock.get(id)),
        ...(row.parent_id ? { categoryId: row.parent_id } : {}),
        ...(row.image_id ? { imageUrl: this.media.url(merchantId, row.image_id) } : {}),
        images: [...(row.image_id ? [row.image_id] : []), ...(gallery as string[])].map((m) => this.media.url(merchantId, m)),
      };
    });
  }
}
