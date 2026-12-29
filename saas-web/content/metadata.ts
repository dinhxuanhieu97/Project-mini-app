import type { Metadata } from 'next';
import { dictionary } from './i18n';
import { fill } from './i18n/fill';
import { homePath, webLocales, type Locale } from './i18n/locales';
import { site } from './site';

const ogLocale = { vi: 'vi_VN', en: 'en_US', 'zh-CN': 'zh_CN' };

export function siteMetadata(locale: Locale): Metadata {
  const { meta } = dictionary(locale);
  return {
    metadataBase: new URL(site.url),
    title: { default: fill(meta.title, { name: site.name }), template: `%s | ${site.name}` },
    description: meta.description,
    alternates: { canonical: './' },
    // Next lấy tiêu đề và mô tả của từng trang, ảnh chia sẻ ở app/opengraph-image.jpg.
    openGraph: { type: 'website', locale: ogLocale[locale], siteName: site.name, url: './' },
    twitter: { card: 'summary_large_image' },
    robots: site.indexable ? undefined : { index: false, follow: false },
  };
}

/** Chỉ trang chủ có bản dịch. */
export function homeMetadata(locale: Locale): Metadata {
  const canonical = homePath(locale);
  if (webLocales.length < 2 || !webLocales.includes(locale)) return { alternates: { canonical } };
  const languages = Object.fromEntries(webLocales.map((l) => [l, homePath(l)]));
  return { alternates: { canonical, languages: { ...languages, 'x-default': '/' } } };
}
