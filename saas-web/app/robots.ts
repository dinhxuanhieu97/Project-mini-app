import type { MetadataRoute } from 'next';
import { site } from '../content/site';

export const dynamic = 'force-static';

/** Chưa cho mở tìm kiếm thì chặn hết; khớp với thẻ noindex ở layout. */
export default function robots(): MetadataRoute.Robots {
  return site.indexable
    ? { rules: { userAgent: '*', allow: '/' }, sitemap: `${site.url}/sitemap.xml` }
    : { rules: { userAgent: '*', disallow: '/' } };
}
