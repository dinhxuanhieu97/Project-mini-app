import { Inject, Injectable } from '@nestjs/common';
import { CONTENT_DATA, PublicContent, validateAppConfig, type TemplateView } from '@saas/schema';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { notFound } from '../common/errors';
import { MediaService, type MediaOptions } from '../content/media.service';
import { MEDIA_OPTIONS } from '../tokens';
import { TEMPLATES, findTemplate, templateConfig, templateContent, type TemplateDef } from './catalog';

/** Id cố định cho bản xem trước (chưa có dòng nào trong DB). */
const previewId = (template: number, n: number) => `00000000-0000-4000-8000-${String(template * 1000 + n).padStart(12, '0')}`;
const PREVIEW_DATE = '2026-01-01T00:00:00.000Z';
const IMAGE_DIR = join(__dirname, 'images');
/** Đổi bộ ảnh thì đổi giá trị này, để trình duyệt không giữ ảnh cũ trong thời gian cache. */
const IMAGE_VERSION = '?v=photo3';


@Injectable()
export class TemplatesService {
  private readonly images = new Map<string, Buffer>();

  constructor(
    private readonly media: MediaService,
    @Inject(MEDIA_OPTIONS) private readonly opts: MediaOptions,
  ) {}

  get(slug: string): TemplateDef {
    const t = findTemplate(slug);
    if (!t) throw notFound('Không tìm thấy mẫu này');
    return t;
  }

  list(): TemplateView[] {
    return TEMPLATES.map((t) => this.view(t.slug));
  }

  view(slug: string): TemplateView {
    const t = this.get(slug);
    const index = TEMPLATES.indexOf(t);
    const config = validateAppConfig(templateConfig(t, t.name));
    if (!config.ok) throw new Error(`Mẫu ${slug} sai cấu hình: ${JSON.stringify(config.issues)}`);

    const entries = templateContent(t);
    const base = this.opts.publicBaseUrl.replace(/\/$/, '');
    const categoryIds = new Map(entries.filter((e) => e.kind === 'category').map((e) => [e.title, previewId(index, e.image)]));
    const of = (kind: string) =>
      entries
        .filter((e) => e.kind === kind)
        .map((e) => ({ id: previewId(index, e.image), imageUrl: `${base}/v1/public/templates/${slug}/images/${e.image}${IMAGE_VERSION}`, entry: e }));
    const named = (kind: string) => of(kind).map(({ entry, ...x }) => ({ ...x, name: entry.title, ...entry.data }));
    const titled = (kind: string) => of(kind).map(({ entry, ...x }) => ({ ...x, title: entry.title, ...entry.data }));

    const content = PublicContent.parse({
      banners: titled('banner'),
      services: named('service'),
      promotions: titled('promotion'),
      news: [],
      categories: named('category'),
      products: of('product').map(({ entry, ...x }) => ({
        ...x,
        name: entry.title,
        ...entry.data,
        featured: false,
        createdAt: PREVIEW_DATE,
        ...(entry.category ? { categoryId: categoryIds.get(entry.category) } : {}),
      })),
    });
    return { slug: t.slug, name: t.name, industry: t.industry, summary: t.summary, config: config.config, content };
  }

  /** Ảnh JPEG số n của mẫu. */
  image(slug: string, n: number): Buffer {
    const t = this.get(slug);
    if (!Number.isInteger(n) || n < 0 || n >= templateContent(t).length) throw notFound('Không tìm thấy ảnh');
    const key = `${slug}/${n}`;
    let image = this.images.get(key);
    if (!image) {
      image = readFileSync(join(IMAGE_DIR, t.slug, `${n}.jpg`));
      this.images.set(key, image);
    }
    return image;
  }

  /**
   * Chép ảnh và nội dung mẫu vào cửa hàng MỚI, trong transaction đang mở của chính cửa hàng đó.
   * Transaction thất bại thì nơi gọi phải xóa thư mục ảnh của cửa hàng (MediaService.discard).
   */
  async copyInto(c: PoolClient, merchantId: string, slug: string): Promise<void> {
    const t = this.get(slug);
    const categoryIds = new Map<string, string>();
    for (const e of templateContent(t)) {
      const imageId = await this.media.insertInTx(c, merchantId, this.image(slug, e.image), 'image/jpeg');
      const id = uuidv7();
      await c.query(
        `INSERT INTO content_items (id, merchant_id, kind, title, data, image_id, sort_order, parent_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, merchantId, e.kind, e.title, CONTENT_DATA[e.kind].parse(e.data), imageId, e.sortOrder, e.category ? categoryIds.get(e.category) : null],
      );
      if (e.kind === 'category') categoryIds.set(e.title, id);
    }
  }
}
