import type { MetadataRoute } from 'next';
import { homePath, webLocales } from '../content/i18n/locales';
import { routes } from '../content/routes';
import { site } from '../content/site';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const homes = webLocales.filter((locale) => locale !== 'vi').map(homePath);
  return [...routes, ...homes].map((path) => ({ url: `${site.url}${path === '/' ? '' : path}`, changeFrequency: 'monthly', priority: path === '/' || homes.includes(path) ? 1 : 0.6 }));
}
