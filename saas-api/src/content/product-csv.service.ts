import { Injectable } from '@nestjs/common';
import { CONTENT_DATA, ContentInput, type ProductImportIssue, type ProductImportResult } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { badRequest } from '../common/errors';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { DbService } from '../db/db.service';
import {
  CSV_MAX_CHARS,
  columnLabel,
  fold,
  formatCsv,
  parseBool,
  parseMoney,
  readProductCsv,
  splitCategory,
  type ColumnKey,
  type ExportRow,
  type ParsedRow,
} from './product-csv';
import { NOT_DEMO } from './staged';

const ImportInput = z.object({ csv: z.string().max(CSV_MAX_CHARS), apply: z.boolean().default(false) }).strict();

interface Cat {
  id: string;
  title: string;
  parentId: string | null;
}
interface Existing {
  id: string;
  title: string;
  data: Record<string, unknown>;
  parentId: string | null;
  sortOrder: number;
  visible: boolean;
}
/** Danh mục sẽ tạo; `key` là đường dẫn đã chuẩn hóa ("cha" hoặc "cha>con"). */
interface NewCat {
  key: string;
  title: string;
  parentKey: string | null;
  parentId: string | null;
}
interface Plan {
  line: number;
  existing?: Existing;
  title: string;
  /** id danh mục có sẵn, hoặc khóa của danh mục sẽ tạo. */
  category: { id: string } | { newKey: string } | null;
  data: Record<string, unknown>;
  sortOrder: number;
  visible: boolean;
}

/** So sánh không phụ thuộc thứ tự khóa. */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val) => (val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b))) : val));

const COLUMN_OF_FIELD: Record<string, ColumnKey> = { title: 'title', price: 'price', originalPrice: 'originalPrice', unit: 'unit', description: 'description', featured: 'featured', sortOrder: 'sortOrder' };

@Injectable()
export class ProductCsvService {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /** Toàn bộ sản phẩm, đúng thứ tự hiển thị, ở định dạng nhập lại được. */
  export(merchantId: string): Promise<{ csv: string; count: number }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const cats = await this.categories(c);
      const label = (id: string | null) => {
        const cat = cats.find((x) => x.id === id);
        if (!cat) return '';
        const parent = cats.find((x) => x.id === cat.parentId);
        return parent ? `${parent.title} > ${cat.title}` : cat.title;
      };
      const r = await c.query(`SELECT title, data, parent_id, sort_order, visible FROM content_items WHERE kind = 'product' AND trashed_at IS NULL AND ${NOT_DEMO} ORDER BY sort_order, created_at, id`);
      const rows: ExportRow[] = r.rows.map((x) => ({
        title: x.title,
        category: label(x.parent_id),
        price: x.data.price,
        originalPrice: x.data.originalPrice,
        unit: x.data.unit,
        featured: x.data.featured === true,
        visible: x.visible,
        sortOrder: x.sort_order,
        description: x.data.description,
      }));
      return { csv: formatCsv(rows), count: rows.length };
    });
  }

  private async categories(c: PoolClient): Promise<Cat[]> {
    const r = await c.query(`SELECT id, title, parent_id FROM content_items WHERE kind = 'category' AND ${NOT_DEMO} ORDER BY sort_order, created_at, id`);
    return r.rows.map((x) => ({ id: x.id, title: x.title, parentId: x.parent_id }));
  }

  /** Xem trước (apply = false) hoặc ghi thật (apply = true). Ghi thật là tất cả hoặc không gì: có lỗi thì không ghi dòng nào. */
  import(merchantId: string, body: unknown): Promise<ProductImportResult> {
    const input = ImportInput.safeParse(body);
    if (!input.success) throw badRequest('Dữ liệu nhập không hợp lệ', input.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    const parsed = readProductCsv(input.data.csv);
    const result: ProductImportResult = {
      applied: false,
      created: 0,
      updated: 0,
      unchanged: 0,
      categoriesCreated: [],
      ignoredColumns: parsed.ignored,
      errors: parsed.errors.map((message) => ({ line: null, message })),
    };
    if (result.errors.length) return Promise.resolve(result);

    return this.db.withMerchant(merchantId, async (c) => {
      // Cùng khóa với sửa cây danh mục: nhập song song không tạo trùng danh mục.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`category:${merchantId}`]);
      const cats = await this.categories(c);
      const existing = (
        await c.query(`SELECT id, title, data, parent_id, sort_order, visible FROM content_items WHERE kind = 'product' AND trashed_at IS NULL AND ${NOT_DEMO} ORDER BY sort_order, created_at, id`)
      ).rows.map((x): Existing => ({ id: x.id, title: x.title, data: x.data, parentId: x.parent_id, sortOrder: x.sort_order, visible: x.visible }));

      const byTitle = new Map<string, Existing[]>();
      for (const e of existing) byTitle.set(fold(e.title), [...(byTitle.get(fold(e.title)) ?? []), e]);
      const errors: ProductImportIssue[] = [];
      const newCats = new Map<string, NewCat>();
      const plans: Plan[] = [];
      const seen = new Map<string, number>();
      let nextSort = existing.reduce((n, e) => Math.max(n, e.sortOrder), 0);

      const resolveCategory = (cell: string, line: number): Plan['category'] | undefined => {
        const parts = splitCategory(cell);
        if (parts.length === 0) return null;
        const bad = (message: string) => (errors.push({ line, column: columnLabel('category'), message }), undefined);
        if (parts.length > 2) return bad('Danh mục chỉ có 2 cấp: “Cha > Con”.');
        if (parts.some((p) => p.length > 120)) return bad('Tên danh mục tối đa 120 ký tự.');
        const key = parts.map(fold).join('>');
        if (newCats.has(key)) return { newKey: key };
        if (parts.length === 1) {
          const same = cats.filter((x) => fold(x.title) === fold(parts[0]!));
          if (same.length === 1) return { id: same[0]!.id };
          if (same.length > 1) return bad(`Có ${same.length} danh mục tên “${parts[0]}”. Ghi rõ “Cha > Con”.`);
          newCats.set(key, { key, title: parts[0]!, parentKey: null, parentId: null });
          return { newKey: key };
        }
        const roots = cats.filter((x) => !x.parentId && fold(x.title) === fold(parts[0]!));
        if (roots.length > 1) return bad(`Có ${roots.length} danh mục tên “${parts[0]}”.`);
        const rootKey = fold(parts[0]!);
        let parentId: string | null = null;
        let parentKey: string | null = null;
        if (roots[0]) {
          parentId = roots[0].id;
          const kids = cats.filter((x) => x.parentId === parentId && fold(x.title) === fold(parts[1]!));
          if (kids.length > 1) return bad(`Có ${kids.length} danh mục con tên “${parts[1]}” trong “${parts[0]}”.`);
          if (kids[0]) return { id: kids[0].id };
        } else {
          if (!newCats.has(rootKey)) newCats.set(rootKey, { key: rootKey, title: parts[0]!, parentKey: null, parentId: null });
          parentKey = rootKey;
        }
        newCats.set(key, { key, title: parts[1]!, parentKey, parentId });
        return { newKey: key };
      };

      const plan = (row: ParsedRow) => {
        const { line, cells } = row;
        const has = (k: ColumnKey) => cells[k] !== undefined;
        const fail = (column: ColumnKey, message: string) => errors.push({ line, column: columnLabel(column), message });
        const before = errors.length;
        const title = (cells.title ?? '').trim();
        if (!title) return fail('title', 'Thiếu tên sản phẩm.');
        const matches = byTitle.get(fold(title)) ?? [];
        const firstLine = seen.get(fold(title));
        if (firstLine) return fail('title', `Trùng tên với dòng ${firstLine}.`);
        seen.set(fold(title), line);
        if (matches.length > 1) return fail('title', `Cửa hàng đang có ${matches.length} sản phẩm cùng tên này. Đổi tên để phân biệt rồi nhập lại.`);
        const prev = matches[0];

        const data: Record<string, unknown> = prev ? { ...prev.data } : { featured: false, gallery: [] };
        const price = parseMoney(cells.price ?? '');
        if (price === null) fail('price', cells.price ? 'Giá bán phải là số tiền đồng, ví dụ 189000 hoặc 189.000.' : 'Thiếu giá bán.');
        else if (Array.isArray(prev?.data.variants) && prev.data.variants.length > 0) {
          // Giá của sản phẩm có biến thể lấy từ biến thể; file xuất ra ghi giá thấp nhất nên giữ nguyên là hợp lệ.
          if (price !== prev.data.price) fail('price', 'Sản phẩm này có biến thể nên giá nằm ở từng biến thể. Sửa trong trang sản phẩm, hoặc để nguyên giá trong file.');
        } else data.price = price;
        if (has('originalPrice')) {
          if (cells.originalPrice === '') delete data.originalPrice;
          else {
            const o = parseMoney(cells.originalPrice!);
            if (o === null) fail('originalPrice', 'Giá gốc phải là số tiền đồng.');
            else data.originalPrice = o;
          }
        }
        const hasVariants = Array.isArray(prev?.data.variants) && prev.data.variants.length > 0;
        for (const k of ['unit', 'description'] as const) {
          if (!has(k)) continue;
          if (k === 'unit' && hasVariants && cells.unit !== '') {
            fail('unit', 'Sản phẩm này có biến thể nên không dùng quy cách (mỗi biến thể có tên riêng). Để trống ô này.');
            continue;
          }
          if (cells[k] === '') delete data[k];
          else data[k] = cells[k];
        }
        const flag = (k: 'featured' | 'visible', current: boolean) => {
          if (!has(k)) return current;
          const v = parseBool(cells[k]!, current);
          if (v === undefined) fail(k, 'Ghi “Có” hoặc “Không”.');
          return v ?? current;
        };
        data.featured = flag('featured', data.featured === true);
        const visible = flag('visible', prev?.visible ?? true);

        let sortOrder = prev?.sortOrder ?? ++nextSort;
        if (has('sortOrder') && cells.sortOrder !== '') {
          if (!/^\d{1,6}$/.test(cells.sortOrder!)) fail('sortOrder', 'Thứ tự là số nguyên từ 0 đến 100000.');
          else sortOrder = Number(cells.sortOrder);
        }
        const category = has('category') ? resolveCategory(cells.category!, line) : prev ? (prev.parentId ? { id: prev.parentId } : null) : null;
        if (category === undefined || errors.length > before) return;

        // Dùng lại luật của form thêm/sửa để mọi giới hạn (độ dài, giá gốc ≥ giá bán) giống nhau.
        const base = ContentInput.safeParse({ title, data, sortOrder, visible });
        const typed = CONTENT_DATA.product.safeParse(data);
        for (const res of [base, typed]) {
          if (res.success) continue;
          for (const i of res.error.issues) fail(COLUMN_OF_FIELD[String(i.path[0] ?? '')] ?? 'title', i.message);
        }
        if (errors.length > before || !base.success || !typed.success) return;
        plans.push({ line, existing: prev, title: base.data.title, category, data: typed.data as Record<string, unknown>, sortOrder, visible });
      };
      parsed.rows.forEach(plan);

      const MAX_PRODUCTS = await this.entitlements.limit(c, 'items.product');
      const MAX_CATEGORIES = await this.entitlements.limit(c, 'items.category');
      const creating = plans.filter((p) => !p.existing).length;
      // Hàng demo chờ xuất bản không tham gia nhập file nhưng vẫn chiếm chỗ trong hạn mức.
      const demo = (await c.query(`SELECT (count(*) FILTER (WHERE kind = 'product'))::int AS products, (count(*) FILTER (WHERE kind = 'category'))::int AS categories FROM content_items WHERE NOT ${NOT_DEMO}`)).rows[0];
      const products = existing.length + demo.products + creating;
      const categories = cats.length + demo.categories + newCats.size;
      if (products > MAX_PRODUCTS) errors.push({ line: null, message: `Sau khi nhập sẽ có ${products} sản phẩm; tối đa ${MAX_PRODUCTS}.` });
      if (categories > MAX_CATEGORIES) errors.push({ line: null, message: `Sau khi nhập sẽ có ${categories} danh mục; tối đa ${MAX_CATEGORIES}.` });

      const changed = (p: Plan) => {
        const e = p.existing!;
        const parent = p.category && 'id' in p.category ? p.category.id : p.category ? '(mới)' : null;
        return stable([e.title, e.data, e.parentId, e.sortOrder, e.visible]) !== stable([p.title, p.data, parent, p.sortOrder, p.visible]);
      };
      result.created = creating;
      result.updated = plans.filter((p) => p.existing && changed(p)).length;
      result.unchanged = plans.filter((p) => p.existing && !changed(p)).length;
      result.categoriesCreated = [...newCats.values()].map((n) => (n.parentKey ? `${newCats.get(n.parentKey)!.title} > ${n.title}` : n.parentId ? `${cats.find((x) => x.id === n.parentId)!.title} > ${n.title}` : n.title));
      result.errors = errors.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
      if (errors.length || !input.data.apply) return result;

      // Ghi thật: danh mục cha trước, rồi danh mục con, rồi sản phẩm.
      const ids = new Map<string, string>();
      let catSort = cats.length;
      for (const level of [null, 'child'] as const) {
        for (const n of newCats.values()) {
          if ((n.parentKey || n.parentId ? 'child' : null) !== level) continue;
          const id = uuidv7();
          ids.set(n.key, id);
          await c.query(
            `INSERT INTO content_items (id, merchant_id, kind, title, data, image_id, sort_order, visible, parent_id)
             VALUES ($1, $2, 'category', $3, '{}', NULL, $4, true, $5)`,
            [id, merchantId, n.title, catSort++, n.parentKey ? ids.get(n.parentKey) : n.parentId],
          );
        }
      }
      for (const p of plans) {
        const parentId = p.category ? ('id' in p.category ? p.category.id : ids.get(p.category.newKey)!) : null;
        if (!p.existing) {
          await c.query(
            `INSERT INTO content_items (id, merchant_id, kind, title, data, image_id, sort_order, visible, parent_id)
             VALUES ($1, $2, 'product', $3, $4, NULL, $5, $6, $7)`,
            [uuidv7(), merchantId, p.title, p.data, p.sortOrder, p.visible, parentId],
          );
        } else if (changed(p)) {
          await c.query('UPDATE content_items SET title = $2, data = $3, sort_order = $4, visible = $5, parent_id = $6, updated_at = now() WHERE id = $1', [
            p.existing.id,
            p.title,
            p.data,
            p.sortOrder,
            p.visible,
            parentId,
          ]);
        }
      }
      result.applied = true;
      return result;
    });
  }
}
