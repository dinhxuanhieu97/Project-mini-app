import { createFormat } from '../../../lib/i18n/format';
import { LOCALES, pickLocale } from '../../../lib/i18n/locales';

export interface SalesSupportInfo {
  hotline?: string | null;
  zalo?: string | null;
  email?: string | null;
}

export interface SalesFeaturePrice {
  priceCredit: number;
  months: number;
}

export interface SalesInfo {
  support?: SalesSupportInfo;
  discount24?: number;
  features?: Record<string, SalesFeaturePrice>;
}

const VND_PER_CREDIT = 1000;

export function safeHotline(raw?: string | null): { display: string; href: string } | null {
  const display = raw?.trim() ?? '';
  if (!display) return null;
  const cleaned = display.replace(/[\s().-]+/g, '');
  const digits = cleaned.replace(/^\+/, '');
  if (!/^\d{6,20}$/.test(digits)) return null;
  return { display, href: `tel:${cleaned.startsWith('+') ? '+' : ''}${digits}` };
}

export function safeZaloUrl(raw?: string | null): string | null {
  const value = raw?.trim() ?? '';
  if (!value) return null;
  if (/^\+?[\d\s().-]+$/.test(value)) {
    const digits = value.replace(/\D+/g, '');
    if (digits.length >= 8 && digits.length <= 15) return `https://zalo.me/${digits}`;
    return null;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'zalo.me' && parsed.hostname !== 'oa.zalo.me') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function safeEmail(raw?: string | null): { display: string; href: string } | null {
  const display = raw?.trim() ?? '';
  if (!display || display.length > 254) return null;
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(display)) return null;
  return { display, href: `mailto:${display}` };
}

export function featurePriceOf(info: SalesInfo | null | undefined, featureKey?: string, locale = 'vi'): { price: string; months: number } | null {
  if (!featureKey || !info?.features) return null;
  const entry = info.features[featureKey];
  if (!entry || !Number.isFinite(entry.priceCredit) || entry.priceCredit <= 0 || !Number.isFinite(entry.months) || entry.months <= 0) {
    return null;
  }
  const price = createFormat(pickLocale(locale, LOCALES)).vnd(Math.round(entry.priceCredit * VND_PER_CREDIT));
  return { price, months: entry.months };
}

export function contactLinksOf(info: SalesInfo | null | undefined) {
  return {
    hotline: safeHotline(info?.support?.hotline),
    zalo: safeZaloUrl(info?.support?.zalo),
    email: safeEmail(info?.support?.email),
  };
}

export async function fetchSalesInfo(fetchFn: typeof fetch = fetch): Promise<SalesInfo | null> {
  try {
    const res = await fetchFn('/api/proxy/public/sales-info', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    return data as SalesInfo;
  } catch {
    return null;
  }
}
