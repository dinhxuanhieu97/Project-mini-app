/** Phần thuần của Kho mẫu (kiểm thử được). */
import type { BlockData } from '@saas/blocks';
import type { BlockType, TemplateView } from '@saas/schema';
import type { Locale } from '../../../lib/i18n/locales';
import type { T } from '../../../lib/i18n/messages';
import { fold } from '../../builder/lib/fold';

type Text = T<'templates'>;

export function previewData({ content }: TemplateView): BlockData {
  const { news, ...rest } = content;
  return { ...rest, news: news.map(({ publishedAt, ...n }) => ({ ...n, date: publishedAt.split('-').reverse().join('/') })) };
}

/** Ảnh nền phía sau điện thoại: ảnh món đầu tiên, vì banner của nhiều mẫu có chữ, làm mờ vẫn lộ ra hai bên máy (S353). */
export const templateScene = ({ content }: TemplateView): string | undefined =>
  (content.services[0] ?? content.products[0])?.imageUrl ?? content.banners[0]?.imageUrl;

export const industries = (list: TemplateView[]) => [...new Set(list.map((t) => t.industry))];

/** Khóa của một ngành trong bộ chữ: "Bán lẻ" → `ban-le`. */
export const industryKey = (industry: string) => fold(industry).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

type Named = Pick<TemplateView, 'name' | 'industry' | 'summary'>;

/**
 * Tên, ngành và mô tả của mẫu cho người dùng Portal. Tiếng Việt luôn là chữ API trả; tiếng khác tra theo `slug`,
 * mẫu chưa dịch thì cũng dùng chữ API. Chữ bên trong mẫu là của Mini App nên không dịch.
 */
export function templateText({ slug, name, industry, summary }: TemplateView, locale: Locale, t: Text): Named {
  if (locale === 'vi') return { name, industry, summary };
  const text = (key: string, fallback: string) => (t.has(key as 'all') ? t(key as 'all') : fallback);
  return {
    name: text(`catalog.${slug}.name`, name),
    industry: text(`industry.${industryKey(industry)}`, industry),
    summary: text(`catalog.${slug}.summary`, summary),
  };
}

/** `industry` là tên ngành API trả. Tìm được cả bằng tên gốc lẫn tên đã dịch. */
export function filterTemplates(list: TemplateView[], query: string, industry: string | null, textOf: (t: TemplateView) => Named = (t) => t) {
  const q = fold(query);
  return list.filter((t) => {
    if (industry && t.industry !== industry) return false;
    const shown = textOf(t);
    return !q || fold(`${t.name} ${t.industry} ${shown.name} ${shown.industry}`).includes(q);
  });
}

/** Loại khối đáng kể ở trang chi tiết mẫu; tên ở `templates.fact.block`. */
const FACT_BLOCKS = ['quick_actions', 'category_grid', 'product_grid', 'service_grid', 'promotion', 'news'] as const satisfies readonly BlockType[];

export function templateFacts({ config, content }: TemplateView, t: Text) {
  const parts = [
    content.services.length ? t('fact.services', { n: content.services.length }) : t('fact.products', { n: content.products.length }),
    ...(content.categories.length ? [t('fact.categories', { n: content.categories.length })] : []),
    t('fact.banners', { n: content.banners.length }),
    t('fact.promotions', { n: content.promotions.length }),
  ];
  return {
    // Mẫu có thể có hai hàng sản phẩm; mỗi loại khối chỉ kể một lần.
    blocks: [...new Set(config.pages.home.blocks.flatMap((b) => FACT_BLOCKS.find((type) => type === b.type) ?? []))].map((type) => t(`fact.block.${type}`)),
    navigation: config.navigation.items.map((i) => i.label).join(' · '),
    sample: t('fact.sample', { items: parts.join(t('fact.separator')) }),
  };
}

/** Trang Đổi mẫu, cũng là nơi quay lại sau khi đăng nhập (S395). */
export const SWITCH_PATH = '/kho-mau?doi=1';

/** Sau khi đăng nhập chỉ quay lại trang tạo shop từ mẫu hoặc trang Đổi mẫu; mọi địa chỉ khác về Tổng quan. `safeNext` ở API giữ cùng danh sách. Giữ cả `/mau/...` cũ vì link đã gửi hoặc đã lưu vẫn còn dùng; Next tự chuyển sang `/kho-mau/...` (xem `next.config.mjs`). */
export const afterLogin = (next: string | null) => (next && /^\/(?:(?:kho-mau|mau)\/[a-z0-9-]{1,40}\/tao|kho-mau\?doi=1)$/.test(next) ? next : '/');

/** Link mở mẫu bằng chính Mini App (`?mau=`, S336), để quét QR xem trên điện thoại. */
export function templateDemoLink(runtimeUrl: string, slug: string): string {
  return `${runtimeUrl.replace(/\/$/, '')}/?mau=${encodeURIComponent(slug)}`;
}

/** Mẫu gợi ý dưới trang chi tiết: cùng ngành trước, thiếu thì thêm mẫu ngành khác. */
export function relatedTemplates(all: TemplateView[], t: TemplateView, count = 3): TemplateView[] {
  const others = all.filter((x) => x.slug !== t.slug);
  return [...others.filter((x) => x.industry === t.industry), ...others.filter((x) => x.industry !== t.industry)].slice(0, count);
}
