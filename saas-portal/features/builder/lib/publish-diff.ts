import type { AppConfig, RawBlock } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';
import { blockName, stable } from './builder';

const THEME_KEYS = ['primaryColor', 'textColor', 'backgroundColor', 'radius'] as const;
const FEATURE_KEYS = ['miniChat', 'miniGame'] as const;

/**
 * Những gì khách sẽ thấy khác đi nếu xuất bản `draft` thay cho `live` (bản đang chạy), bằng ngôn ngữ của Portal.
 * Chưa có bản đang chạy thì đây là lần xuất bản đầu. Mảng rỗng = không có gì khác.
 */
export function describePublish(live: AppConfig | null, draft: AppConfig, t: T<'builder'>): string[] {
  if (!live) return [t('diff.first')];
  const out: string[] = [];

  for (const key of THEME_KEYS) {
    const [a, b] = [live.theme[key], draft.theme[key]];
    if (a !== b) out.push(t('diff.change', { label: t(`diff.theme.${key}`), from: a ?? t('diff.none'), to: b ?? t('diff.none') }));
  }
  if (live.theme.logoUrl !== draft.theme.logoUrl) out.push(t('diff.logo'));

  if (stable(live.navigation) !== stable(draft.navigation)) {
    const names = (c: AppConfig) => c.navigation.items.map((i) => i.label).join(' · ');
    const labels = draft.navigation.showLabels;
    const { style: was, ...before } = live.navigation;
    const { style: now, ...after } = draft.navigation;
    if (stable(before) !== stable(after)) {
      out.push(t(live.navigation.showLabels === labels ? 'diff.nav' : labels ? 'diff.navShow' : 'diff.navHide', { from: names(live), to: names(draft) }));
    }
    // Chỉ đổi kiểu thì tên mục hai bên giống hệt nhau, phải nói riêng (S401).
    if (stable(was ?? {}) !== stable(now ?? {})) out.push(t('diff.navStyle'));
  }

  for (const f of FEATURE_KEYS) {
    if (!!live.features[f] !== !!draft.features[f]) out.push(t(draft.features[f] ? 'diff.on' : 'diff.off', { name: t(`diff.feature.${f}`) }));
  }

  const before = live.pages.home.blocks;
  const after = draft.pages.home.blocks;
  const old = new Map(before.map((b) => [b.id, b]));
  const now = new Set(after.map((b) => b.id));
  for (const b of before) if (!now.has(b.id)) out.push(t('diff.removed', { name: blockName(b.type, t) }));
  after.forEach((b, i) => {
    const prev = old.get(b.id);
    const where = { name: blockName(b.type, t), n: i + 1 };
    if (!prev) return void out.push(t('diff.added', where));
    if (!!prev.hidden !== !!b.hidden) out.push(t(b.hidden ? 'diff.hidden' : 'diff.shown', where));
    if (prev.variant !== b.variant) out.push(t('diff.variant', where));
    if (stable(prev.props) !== stable(b.props)) out.push(t('diff.edited', where));
  });
  const common = (list: RawBlock[], keep: Set<string>) => list.filter((b) => keep.has(b.id)).map((b) => b.id).join();
  const ids = new Set(before.map((b) => b.id));
  if (common(before, now) !== common(after, ids)) out.push(t('diff.order'));
  return out;
}
