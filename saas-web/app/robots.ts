import type { MetadataRoute } from 'next';
import { site } from '../content/site';

export const dynamic = 'force-static';

/** Robot chỉ đọc trang để vẽ thẻ xem trước khi gửi link; không đưa trang vào kết quả tìm kiếm. */
const LINK_PREVIEW_BOTS = ['facebookexternalhit', 'Twitterbot'];

/** Chưa cho mở tìm kiếm thì chặn hết trừ robot xem trước link; khớp với thẻ noindex ở layout. */
export default function robots(): MetadataRoute.Robots {
  return site.indexable
    ? { rules: { userAgent: '*', allow: '/' }, sitemap: `${site.url}/sitemap.xml` }
    : { rules: [{ userAgent: LINK_PREVIEW_BOTS, allow: '/' }, { userAgent: '*', disallow: '/' }] };
}
