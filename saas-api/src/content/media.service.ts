import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { ApiError, badRequest, notFound } from '../common/errors';
import { DbService } from '../db/db.service';
import { MEDIA_OPTIONS } from '../tokens';
import { EntitlementsService } from '../entitlements/entitlements.service';

export interface MediaOptions {
  /** Thư mục lưu ảnh. Production phải là kho lưu trữ đặt tại Việt Nam (S04). */
  dir: string;
  publicBaseUrl: string;
  maxBytes: number;
  /** Chỉ test dùng để đặt nhanh hạn mức nhỏ; hạn mức thật lấy từ gói và quyền lợi (EntitlementsService). */
  quotaBytes?: number;
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type MediaSource = 'shop' | 'feedback';
type ImageType = (typeof IMAGE_TYPES)[number];

/** Nhận dạng theo nội dung file, không tin Content-Type do người gửi khai. SVG không được nhận. */
export function sniffImage(b: Buffer): ImageType | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

@Injectable()
export class MediaService {
  constructor(
    private readonly db: DbService,
    @Inject(MEDIA_OPTIONS) private readonly opts: MediaOptions,
    private readonly entitlements: EntitlementsService,
  ) {}

  url(merchantId: string, mediaId: string): string {
    return `${this.opts.publicBaseUrl.replace(/\/$/, '')}/v1/public/media/${merchantId}/${mediaId}`;
  }

  private path(merchantId: string, mediaId: string) {
    return join(this.opts.dir, merchantId, mediaId);
  }

  async upload(merchantId: string, body: unknown) {
    const image = await this.storeUpload(merchantId, body, 'shop');
    return { ...image, url: this.url(merchantId, image.id) };
  }

  uploadFeedback(merchantId: string, body: unknown, assertEnabled: (c: PoolClient) => Promise<void>) {
    return this.storeUpload(merchantId, body, 'feedback', assertEnabled);
  }

  private async storeUpload(merchantId: string, body: unknown, source: MediaSource, beforeInsert?: (c: PoolClient) => Promise<void>) {
    if (!Buffer.isBuffer(body) || body.length === 0) throw badRequest('Gửi file ảnh trong thân request (JPEG, PNG hoặc WebP)');
    if (body.length > this.opts.maxBytes) throw new ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', 'Ảnh quá lớn');
    const type = sniffImage(body);
    if (!type) throw badRequest('Chỉ nhận ảnh JPEG, PNG hoặc WebP');
    let id = '';
    let stale: string[] = [];
    try {
      await this.db.withMerchant(merchantId, async (c) => {
        // Khóa dòng shop để hai lần tải song song không cùng lọt qua hạn mức.
        await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
        await beforeInsert?.(c);
        if (source === 'feedback') {
          stale = await this.dropStaleFeedback(c);
          const full = !(await this.entitlements.hasFeedbackRoom(c, body.length)) || !(await this.entitlements.hasRoom(c, 'storage_bytes', body.length));
          // Hết chỗ thì không ném lỗi trong transaction, để việc dọn ảnh bỏ dở ở trên vẫn được chốt.
          if (full) return;
        } else await this.assertRoom(c, body.length);
        id = uuidv7();
        await this.insertInTx(c, merchantId, body, type, source, id);
      });
    } catch (e) {
      if (id) await rm(this.path(merchantId, id), { force: true });
      throw e;
    }
    await this.removeFiles(merchantId, stale);
    if (!id) throw new ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'QUOTA_EXCEEDED', 'Kho ảnh đã đầy. Bạn vẫn có thể gửi phản ánh không kèm ảnh.');
    return { id, contentType: type, size: body.length };
  }

  /** Ảnh phản ánh tải lên mà quá 1 giờ chưa gắn vào phiếu nào là bỏ dở: xóa để không chiếm kho mãi. Trả về ảnh đã xóa. */
  private async dropStaleFeedback(c: PoolClient): Promise<string[]> {
    const r = await c.query(
      `DELETE FROM media md WHERE md.source = 'feedback' AND md.created_at < now() - interval '1 hour'
       AND NOT EXISTS (SELECT 1 FROM feedback_tickets WHERE image_ids @> ARRAY[md.id]) RETURNING md.id`,
    );
    return r.rows.map((x) => x.id as string);
  }

  /** Báo lỗi nếu thêm `bytes` thì vượt hạn mức dung lượng. Gọi sau khi đã khóa dòng shop. */
  assertRoom(c: PoolClient, bytes: number): Promise<void> {
    return this.entitlements.assertRoom(c, 'storage_bytes', bytes);
  }

  /** Nội dung file ảnh của shop; null nếu file không còn. Nơi gọi phải đã xác nhận ảnh thuộc shop dưới RLS. */
  file(merchantId: string, mediaId: string): Promise<Buffer | null> {
    return readFile(this.path(merchantId, mediaId)).catch(() => null);
  }

  removeFile(merchantId: string, mediaId: string): Promise<void> {
    return rm(this.path(merchantId, mediaId), { force: true });
  }

  /** Ghi một ảnh (dòng DB và file) trong transaction của cửa hàng. Không kiểm hạn mức. */
  async insertInTx(c: PoolClient, merchantId: string, body: Buffer, type: ImageType, source: MediaSource = 'shop', id = uuidv7()): Promise<string> {
    await c.query('INSERT INTO media (id, merchant_id, content_type, size_bytes, source) VALUES ($1, $2, $3, $4, $5)', [id, merchantId, type, body.length, source]);
    await mkdir(join(this.opts.dir, merchantId), { recursive: true });
    await writeFile(this.path(merchantId, id), body);
    return id;
  }

  /** Xóa toàn bộ file ảnh của một cửa hàng vừa tạo hụt (transaction đã hủy). */
  discard(merchantId: string): Promise<void> {
    return rm(join(this.opts.dir, merchantId), { recursive: true, force: true });
  }

  async read(merchantId: string, mediaId: string): Promise<{ type: string; data: Buffer }> {
    const row = await this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT md.content_type FROM media md JOIN merchants m ON m.id = md.merchant_id
         WHERE md.id = $1 AND md.source = 'shop' AND m.status = 'active'`,
        [mediaId],
      );
      return r.rows[0];
    });
    if (!row) throw notFound('Không tìm thấy ảnh');
    const data = await this.file(merchantId, mediaId);
    if (!data) throw notFound('Không tìm thấy ảnh');
    return { type: row.content_type, data };
  }

  /** Liệt kê tất cả ảnh đã upload của một merchant, mới nhất trước. */
  async list(merchantId: string): Promise<{ items: MediaListItem[] }> {
    const rows = await this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT id, content_type, size_bytes, created_at
         FROM media
         WHERE merchant_id = $1 AND source = 'shop'
         ORDER BY created_at DESC`,
        [merchantId],
      );
      return r.rows;
    });
    const items: MediaListItem[] = rows.map((row: { id: string; content_type: string; size_bytes: number; created_at: Date }) => ({
      id: row.id,
      url: this.url(merchantId, row.id),
      contentType: row.content_type as string,
      size: row.size_bytes as number,
      createdAt: (row.created_at as Date).toISOString(),
    }));
    return { items };
  }

  /** Ảnh còn được dùng: mục nội dung (ảnh chính, thư viện ảnh), logo cửa hàng, bản nháp hoặc bất kỳ bản đã phát hành nào. Gọi trong transaction của shop. */
  async inUse(c: PoolClient, mediaId: string): Promise<boolean> {
    const r = await c.query(`SELECT ${inUseSql('$1::uuid')} AS used`, [mediaId]);
    return r.rows[0].used === true;
  }

  /** Xóa một ảnh không còn dùng: 404 nếu không có (kể cả ảnh của shop khác), 409 nếu đang được dùng. */
  async deleteMedia(merchantId: string, mediaId: string): Promise<void> {
    const outcome = await this.db.withMerchant(merchantId, async (c) => {
      // Khóa dòng shop như khi tải ảnh: các thao tác ảnh của cùng shop chạy lần lượt (role ứng dụng không có quyền UPDATE trên media nên không khóa dòng ảnh được).
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      if (!(await c.query('SELECT 1 FROM media WHERE id = $1', [mediaId])).rowCount) return 'missing';
      if (await this.inUse(c, mediaId)) return 'used';
      await c.query('DELETE FROM media WHERE id = $1', [mediaId]);
      return 'deleted';
    });
    if (outcome === 'missing') throw notFound('Không tìm thấy ảnh');
    if (outcome === 'used') throw mediaInUse();
    // Xóa file sau khi xóa dòng DB đã chốt (file mồ côi dễ dọn hơn dòng DB mất file).
    await this.removeFile(merchantId, mediaId);
  }

  /** Xóa dòng DB của các ảnh không còn dùng, trong transaction của shop. Trả về ảnh đã xóa; nơi gọi xóa file sau khi chốt. */
  async dropUnused(c: PoolClient, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const r = await c.query(`DELETE FROM media md WHERE md.id = ANY($1::uuid[]) AND NOT ${inUseSql('md.id')} RETURNING md.id`, [ids]);
    return r.rows.map((x) => x.id as string);
  }

  /** Xóa file của nhiều ảnh. Lỗi đĩa không làm hỏng việc đã chốt trong DB. */
  async removeFiles(merchantId: string, ids: string[]): Promise<void> {
    await Promise.all(ids.map((id) => this.removeFile(merchantId, id).catch(() => undefined)));
  }

  /**
   * Ảnh không còn nơi nào dùng (xem `inUse`). dryRun (mặc định): chỉ liệt kê. Ngược lại xóa đúng các ảnh đó.
   * `orphans` là ảnh rảnh (dryRun) hoặc ảnh đã xóa thật; `deleted` là số ảnh đã xóa.
   */
  async cleanup(merchantId: string, dryRun = true): Promise<{ orphans: string[]; deleted: number }> {
    const ids = await this.db.withMerchant(merchantId, async (c) => {
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      const free = (await c.query(`SELECT md.id FROM media md WHERE NOT ${inUseSql('md.id')} ORDER BY md.created_at, md.id`)).rows.map((r) => r.id as string);
      if (dryRun || free.length === 0) return free;
      const r = await c.query(`DELETE FROM media md WHERE md.id = ANY($1::uuid[]) AND NOT ${inUseSql('md.id')} RETURNING md.id`, [free]);
      const gone = new Set(r.rows.map((x) => x.id as string));
      return free.filter((id) => gone.has(id));
    });
    if (dryRun) return { orphans: ids, deleted: 0 };
    for (const id of ids) await this.removeFile(merchantId, id);
    return { orphans: ids, deleted: ids.length };
  }
}

/** Biểu thức SQL đúng khi ảnh `id` còn được dùng. Dựa vào RLS: chỉ thấy dữ liệu của shop đang thao tác. */
function inUseSql(id: string): string {
  return `(
    EXISTS (SELECT 1 FROM content_items WHERE image_id = ${id} OR position(${id}::text IN data::text) > 0)
    OR EXISTS (SELECT 1 FROM shop_profiles WHERE position(${id}::text IN data::text) > 0)
    OR EXISTS (SELECT 1 FROM app_drafts WHERE position(${id}::text IN config::text || coalesce(undo_config::text, '')) > 0)
    OR EXISTS (SELECT 1 FROM app_releases WHERE position(${id}::text IN config::text) > 0)
    OR EXISTS (SELECT 1 FROM feedback_tickets WHERE image_ids @> ARRAY[${id}])
  )`;
}

const mediaInUse = () =>
  new ApiError(HttpStatus.CONFLICT, 'MEDIA_IN_USE', 'Ảnh đang được dùng (sản phẩm kể cả trong thùng rác, logo hoặc giao diện đã lưu/phát hành hoặc phản ánh), gỡ ảnh khỏi những chỗ đó trước khi xóa');

export interface MediaListItem {
  id: string;
  url: string;
  contentType: string;
  size: number;
  createdAt: string;
}
