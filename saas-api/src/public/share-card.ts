/**
 * Thẻ xem trước khi gửi link bản web của cửa hàng qua Zalo, Facebook (S479). Robot lấy thẻ không chạy JavaScript,
 * nên nginx của `saas-runtime` chèn đoạn HTML này vào `index.html` (SSI).
 */
export interface ShareCard {
  title: string;
  description: string;
  image?: { url: string; large: boolean };
}

export const DEFAULT_SHARE_CARD: ShareCard = { title: 'Mini App', description: 'Xem sản phẩm, dịch vụ và liên hệ cửa hàng.' };

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Gộp khoảng trắng, cắt độ dài rồi escape: mọi chữ ở đây do chủ shop nhập. */
const clean = (value: string, max: number) =>
  Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, max).join('').replace(/[&<>"']/g, (c) => ENTITIES[c]!);

export function renderShareCard(card: ShareCard): string {
  const title = clean(card.title, 100);
  const description = clean(card.description, 200);
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    ...(card.image ? [`<meta property="og:image" content="${clean(card.image.url, 2048)}">`] : []),
    `<meta name="twitter:card" content="${card.image?.large ? 'summary_large_image' : 'summary'}">`,
  ];
  return tags.join('\n');
}
