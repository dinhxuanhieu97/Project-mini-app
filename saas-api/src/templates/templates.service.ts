import { Inject, Injectable } from '@nestjs/common';
import { CONTENT_DATA, PublicContent, validateAppConfig, type TemplateView } from '@saas/schema';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { notFound } from '../common/errors';
import { MediaService, type MediaOptions } from '../content/media.service';
import { MEDIA_OPTIONS } from '../tokens';
import { TEMPLATES, findTemplate, templateConfig, templateContent, type PostIds, type TemplateDef } from './catalog';

/** Id cố định cho bản xem trước (chưa có dòng nào trong DB). */
const previewId = (template: number, n: number) => `00000000-0000-4000-8000-${String(template * 1000 + n).padStart(12, '0')}`;
const PREVIEW_DATE = '2026-01-01T00:00:00.000Z';
const IMAGE_DIR = join(__dirname, 'images');

@Injectable()
export class TemplatesService {
  private readonly images = new Map<string, Buffer>();
  private readonly versions = new Map<string, string>();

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
    return TEMPLATES.map((t) => {
      const { details: _details, ...view } = this.view(t.slug);
      return view;
    });
  }

  view(slug: string): TemplateView {
    const t = this.get(slug);
    const index = TEMPLATES.indexOf(t);
    const entries = templateContent(t);
    const postIds: PostIds = new Map(entries.filter((e) => e.kind === 'post').map((e) => [e.title, previewId(index, e.image)]));
    const config = validateAppConfig(templateConfig(t, t.name, postIds));
    if (!config.ok) throw new Error(`Mẫu ${slug} sai cấu hình: ${JSON.stringify(config.issues)}`);

    const base = this.opts.publicBaseUrl.replace(/\/$/, '');
    const categoryIds = new Map(entries.filter((e) => e.kind === 'category').map((e) => [e.title, previewId(index, e.image)]));
    const of = (kind: string) =>
      entries
        .filter((e) => e.kind === kind)
        .map((e) => ({ id: previewId(index, e.image), imageUrl: `${base}/v1/public/templates/${slug}/images/${e.image}?v=${this.imageVersion(slug, e.image)}`, entry: e }));
    const named = (kind: string) => of(kind).map(({ entry, ...x }) => ({ ...x, name: entry.title, ...entry.data }));
    const titled = (kind: string) => of(kind).map(({ entry, ...x }) => ({ ...x, title: entry.title, ...entry.data }));

    const content = PublicContent.parse({
      banners: titled('banner'),
      services: named('service'),
      promotions: titled('promotion'),
      news: titled('post'),
      categories: named('category'),
      products: of('product').map(({ entry, ...x }) => ({
        ...x,
        name: entry.title,
        featured: false,
        ...entry.data,
        createdAt: PREVIEW_DATE,
        ...(entry.category ? { categoryId: categoryIds.get(entry.category) } : {}),
      })),
    });
    const text = (kind: string, key: string) =>
      Object.fromEntries(of(kind).flatMap(({ id, entry }) => (typeof entry.data[key] === 'string' ? [[id, entry.data[key] as string]] : [])));
    const details = { products: text('product', 'description'), posts: text('post', 'body') };
    return { slug: t.slug, name: t.name, industry: t.industry, summary: t.summary, config: config.config, content, details };
  }

  /** Id cho các bài viết của mẫu, tạo trước để lối tắt trong bản nháp và bài viết chép vào cửa hàng dùng chung. */
  newPostIds(slug: string): PostIds {
    return new Map((this.get(slug).news ?? []).map(({ title }) => [title, uuidv7()]));
  }

  /** Dấu nội dung của ảnh trên đường dẫn: thay ảnh thì đường dẫn đổi theo, nên trình duyệt được giữ ảnh rất lâu (S460). */
  imageVersion(slug: string, n: number): string {
    const key = `${slug}/${n}`;
    let version = this.versions.get(key);
    if (!version) {
      version = createHash('sha256').update(this.image(slug, n, 'webp')).digest('hex').slice(0, 10);
      this.versions.set(key, version);
    }
    return version;
  }

  /** Ảnh số n của mẫu. `jpg` là ảnh gốc, chép vào cửa hàng; `webp` là bản nhẹ để xem Kho mẫu. */
  image(slug: string, n: number, type: 'jpg' | 'webp' = 'jpg'): Buffer {
    const t = this.get(slug);
    if (!Number.isInteger(n) || n < 0 || n >= templateContent(t).length) throw notFound('Không tìm thấy ảnh');
    const key = `${slug}/${n}.${type}`;
    let image = this.images.get(key);
    if (!image) {
      image = readFileSync(join(IMAGE_DIR, t.slug, `${n}.${type}`));
      this.images.set(key, image);
    }
    return image;
  }

  /**
   * Chép ảnh và nội dung mẫu vào cửa hàng, trong transaction đang mở của chính cửa hàng đó.
   * Trả về mã các ảnh đã ghi: transaction thất bại thì nơi gọi phải xóa chúng (cửa hàng mới thì MediaService.discard cả thư mục).
   * `staged`: chờ xuất bản, cho cửa hàng đang có (chỉ bản xem trước thấy). `checkRoom`: kiểm hạn mức dung lượng trước.
   * `postIds`: id đã dùng cho lối tắt trong bản nháp (xem newPostIds).
   */
  async copyInto(c: PoolClient, merchantId: string, slug: string, opts: { staged?: boolean; checkRoom?: boolean; postIds?: PostIds } = {}): Promise<string[]> {
    const t = this.get(slug);
    const entries = templateContent(t);
    if (opts.checkRoom) await this.media.assertRoom(c, entries.reduce((n, e) => n + this.image(slug, e.image).length, 0));
    const categoryIds = new Map<string, string>();
    const written: string[] = [];
    for (const e of entries) {
      const imageId = await this.media.insertInTx(c, merchantId, this.image(slug, e.image), 'image/jpeg');
      written.push(imageId);
      const id = (e.kind === 'post' ? opts.postIds?.get(e.title) : undefined) ?? uuidv7();
      await c.query(
        `INSERT INTO content_items (id, merchant_id, kind, title, data, image_id, sort_order, parent_id, visible, staged)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [id, merchantId, e.kind, e.title, CONTENT_DATA[e.kind].parse(e.data), imageId, e.sortOrder, e.category ? categoryIds.get(e.category) : null, !opts.staged, opts.staged ? 'add' : null],
      );
      if (e.kind === 'category') categoryIds.set(e.title, id);
    }
    return written;
  }

  /** Số mục theo loại mà mẫu sẽ thêm vào kho. */
  contentCounts(slug: string): Record<string, number> {
    const n: Record<string, number> = {};
    for (const e of templateContent(this.get(slug))) n[e.kind] = (n[e.kind] ?? 0) + 1;
    return n;
  }
}
