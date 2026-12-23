import type { T } from './i18n/messages';

/** Đổi đường dẫn kỹ thuật của lỗi API (`data.price`) thành tên ô chủ shop nhìn thấy. */
export interface Issue {
  path: (string | number)[];
  message: string;
}

/** "Tên ô: lời báo". Không biết tên ô thì chỉ giữ lời báo, không để lộ đường dẫn kỹ thuật. */
export function issueText(issue: Issue, t: T<'errors'>, extra: Record<string, string> = {}): string {
  const keys = issue.path.filter((p): p is string => typeof p === 'string' && p !== 'data' && p !== 'customer');
  const index = issue.path.find((p): p is number => typeof p === 'number');
  const key = index === undefined ? keys[keys.length - 1] : keys[0];
  const known = `field.${key}` as 'field.name';
  const label = key === undefined ? undefined : (extra[key] ?? (t.has(known) ? t(known) : undefined));
  if (!label) return issue.message;
  return index === undefined ? t('at', { label, message: issue.message }) : t('nth', { label, n: index + 1, message: issue.message });
}
