import type { AppConfig, RawBlock } from '@saas/schema';
import { BLOCK_META, stable } from './builder';

const THEME_LABELS: Record<string, string> = {
  primaryColor: 'Màu thương hiệu',
  textColor: 'Màu chữ',
  backgroundColor: 'Màu nền',
  radius: 'Độ bo góc',
  logoUrl: 'Logo',
};
const FEATURE_LABELS: Record<string, string> = { miniChat: 'Chat với shop', miniGame: 'Mini game' };

const nameOf = (b: RawBlock) => (BLOCK_META as Record<string, { label: string } | undefined>)[b.type]?.label ?? b.type;

/**
 * Những gì khách sẽ thấy khác đi nếu xuất bản `draft` thay cho `live` (bản đang chạy), bằng tiếng Việt.
 * Chưa có bản đang chạy thì đây là lần xuất bản đầu. Mảng rỗng = không có gì khác.
 */
export function describePublish(live: AppConfig | null, draft: AppConfig): string[] {
  if (!live) return ['Lần xuất bản đầu tiên: toàn bộ giao diện hiện tại sẽ lên bản web.'];
  const out: string[] = [];

  for (const key of Object.keys(THEME_LABELS)) {
    const a = (live.theme as Record<string, unknown>)[key];
    const b = (draft.theme as Record<string, unknown>)[key];
    if (a === b) continue;
    out.push(key === 'logoUrl' ? 'Logo: đã đổi' : `${THEME_LABELS[key]}: ${a ?? 'không có'} → ${b ?? 'không có'}`);
  }

  if (stable(live.navigation) !== stable(draft.navigation)) {
    const names = (c: AppConfig) => c.navigation.items.map((i) => i.label).join(' · ');
    out.push(`Thanh điều hướng: ${names(live)} → ${names(draft)}${live.navigation.showLabels !== draft.navigation.showLabels ? ` (${draft.navigation.showLabels ? 'hiện' : 'ẩn'} chữ dưới biểu tượng)` : ''}`);
  }

  for (const f of Object.keys(FEATURE_LABELS)) {
    const a = !!(live.features as Record<string, boolean>)[f];
    const b = !!(draft.features as Record<string, boolean>)[f];
    if (a !== b) out.push(`${FEATURE_LABELS[f]}: ${b ? 'bật' : 'tắt'}`);
  }

  const before = live.pages.home.blocks;
  const after = draft.pages.home.blocks;
  const old = new Map(before.map((b) => [b.id, b]));
  const now = new Set(after.map((b) => b.id));
  for (const b of before) if (!now.has(b.id)) out.push(`Xóa khối ${nameOf(b)}`);
  after.forEach((b, i) => {
    const prev = old.get(b.id);
    const where = `${nameOf(b)} (vị trí ${i + 1})`;
    if (!prev) return void out.push(`Thêm khối ${where}`);
    if (!!prev.hidden !== !!b.hidden) out.push(`${b.hidden ? 'Ẩn' : 'Hiện'} khối ${where}`);
    if (prev.variant !== b.variant) out.push(`Đổi kiểu hiển thị khối ${where}`);
    if (stable(prev.props) !== stable(b.props)) out.push(`Sửa nội dung khối ${where}`);
  });
  const common = (list: RawBlock[], keep: Set<string>) => list.filter((b) => keep.has(b.id)).map((b) => b.id).join();
  const ids = new Set(before.map((b) => b.id));
  if (common(before, now) !== common(after, ids)) out.push('Đổi thứ tự các khối trên trang chủ');
  return out;
}
