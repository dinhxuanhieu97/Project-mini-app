import { useTranslations } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import { creditToVnd, parseAddonKey, type ChangeEntry } from './sales-helpers';

const KNOWN_FEATURE_KEYS = new Set(['members', 'wallet_gateways', 'minichat', 'loyalty', 'minigame', 'affiliate']);

// Dùng chung cho hộp xác nhận và nhật ký.
export function useSalesText() {
  const t = useTranslations('sales');
  const format = useFormat();
  const featureName = (key: string) =>
    KNOWN_FEATURE_KEYS.has(key) ? t(`features.names.${key}` as Parameters<typeof t>[0]) : key;
  const addonName = (key: string) => {
    const parsed = parseAddonKey(key);
    if (!parsed) return key;
    return t(parsed.kind === 'storage' ? 'addons.storageName' : 'addons.branchName', { count: parsed.count });
  };

  function formatChange(entry: ChangeEntry): { label: string; before: string; after: string } {
    switch (entry.kind) {
      case 'support':
        return {
          label: t(`support.${entry.field}` as Parameters<typeof t>[0]),
          before: entry.before || t('emptyValue'),
          after: entry.after || t('emptyValue'),
        };
      case 'discount24':
        return {
          label: t('features.discount24'),
          before: `${format.number(entry.before)}%`,
          after: `${format.number(entry.after)}%`,
        };
      case 'featurePrice':
      case 'addonPrice':
        return {
          label: entry.kind === 'featurePrice' ? featureName(entry.key) : addonName(entry.key),
          before: `${format.number(entry.before)} Credit (${format.vnd(creditToVnd(entry.before))})`,
          after: `${format.number(entry.after)} Credit (${format.vnd(creditToVnd(entry.after))})`,
        };
      case 'featureVisible':
        return {
          label: `${featureName(entry.key)} · ${t('features.visibility')}`,
          before: t(entry.before ? 'features.shown' : 'features.hidden'),
          after: t(entry.after ? 'features.shown' : 'features.hidden'),
        };
      case 'addonActive':
        return {
          label: `${addonName(entry.key)} · ${t('addons.status')}`,
          before: t(entry.before ? 'addons.selling' : 'addons.stopped'),
          after: t(entry.after ? 'addons.selling' : 'addons.stopped'),
        };
      case 'freePlan':
        return {
          label: t(`freePlan.${entry.field}` as Parameters<typeof t>[0]),
          before: format.number(entry.before),
          after: format.number(entry.after),
        };
    }
  }

  return { format, featureName, addonName, formatChange };
}
