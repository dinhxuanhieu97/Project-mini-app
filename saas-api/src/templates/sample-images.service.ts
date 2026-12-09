import { Injectable } from '@nestjs/common';
import type { SampleImagesStatus, SampleImagesResult } from '@saas/schema';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';
import { REPLACED_IMAGES } from './replaced-images';
import { TemplatesService } from './templates.service';

/** Ảnh mẫu đã bị thay, nhận ra theo nội dung file. Đổi bộ ảnh mẫu thì thêm dấu của ảnh cũ vào replaced-images.ts. */
const BY_HASH = new Map(REPLACED_IMAGES.map((r) => [r.sha256, r]));
const SIZES = [...new Set(REPLACED_IMAGES.map((r) => r.bytes))];

interface Outdated {
  mediaId: string;
  template: string;
  image: number;
  /** Số mục nội dung đang dùng ảnh này. */
  uses: number;
}

@Injectable()
export class SampleImagesService {
  constructor(
    private readonly db: DbService,
    private readonly media: MediaService,
    private readonly templates: TemplatesService,
  ) {}

  /** Ảnh đang được nội dung dùng mà vẫn y nguyên ảnh mẫu cũ. Ảnh chủ shop tự tải lên có nội dung khác nên không khớp. */
  private async find(c: PoolClient, merchantId: string): Promise<Outdated[]> {
    const r = await c.query(
      `SELECT md.id, count(*)::int AS uses FROM media md
       JOIN content_items i ON i.image_id = md.id
       WHERE md.content_type IN ('image/png', 'image/jpeg') AND md.size_bytes = ANY($1::int[])
       GROUP BY md.id`,
      [SIZES],
    );
    const found: Outdated[] = [];
    for (const row of r.rows) {
      const data = await this.media.file(merchantId, row.id);
      const old = data && BY_HASH.get(createHash('sha256').update(data).digest('hex'));
      if (old) found.push({ mediaId: row.id, template: old.template, image: old.image, uses: row.uses });
    }
    return found;
  }

  status(merchantId: string): Promise<SampleImagesStatus> {
    return this.db.withMerchant(merchantId, async (c) => ({ outdated: (await this.find(c, merchantId)).reduce((n, o) => n + o.uses, 0) }));
  }

  /**
   * Chỉ đổi ảnh; tên, giá và các trường khác giữ nguyên.
   * Ảnh cũ bị xóa khỏi kho nếu không còn nơi nào dùng, để không chiếm dung lượng. Hạn mức kiểm sau khi xóa.
   * Không đổi updated_at: chủ shop chưa sửa nội dung, các bước bắt đầu vẫn phải coi đó là nội dung mẫu.
   */
  async refresh(merchantId: string): Promise<SampleImagesResult> {
    const written: string[] = [];
    let removed: string[] = [];
    let result: SampleImagesResult;
    try {
      result = await this.db.withMerchant(merchantId, async (c) => {
        // Cùng khóa với tải ảnh: hai lần bấm song song không chép ảnh hai lần, không lọt hạn mức.
        await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
        const found = await this.find(c, merchantId);
        let updated = 0;
        for (const o of found) {
          const id = await this.media.insertInTx(c, merchantId, this.templates.image(o.template, o.image), 'image/jpeg');
          written.push(id);
          const r = await c.query('UPDATE content_items SET image_id = $2 WHERE image_id = $1', [o.mediaId, id]);
          updated += r.rowCount ?? 0;
        }
        const gone: string[] = [];
        for (const o of found) {
          if (await this.media.inUse(c, o.mediaId)) continue;
          await c.query('DELETE FROM media WHERE id = $1', [o.mediaId]);
          gone.push(o.mediaId);
        }
        await this.media.assertRoom(c, 0);
        removed = gone;
        return { updated };
      });
    } catch (e) {
      await Promise.all(written.map((id) => this.media.removeFile(merchantId, id)));
      throw e;
    }
    // Xóa file sau khi đã ghi nhận; file mồ côi nếu bước này lỗi không ảnh hưởng ai.
    await Promise.all(removed.map((id) => this.media.removeFile(merchantId, id).catch(() => undefined)));
    return result;
  }
}
