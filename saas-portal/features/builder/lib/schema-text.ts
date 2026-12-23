/**
 * Câu lỗi khi kiểm bản nháp ngay trong trình duyệt, ở ngôn ngữ khác tiếng Việt.
 * `@saas/schema` dùng chung với Mini App nên vẫn viết câu tiếng Việt; ở đây tra theo đầu câu (ADR-006).
 */
import type { z } from 'zod';
import type { T } from '../../../lib/i18n/messages';

type Text = T<'builder'>;

const SENTENCES = [
  ['Nguồn "category" cần categoryId', 'category'],
  ['Mỗi trang chỉ xuất hiện một lần', 'pageOnce'],
  ['Thanh điều hướng phải có Trang chủ', 'navHome'],
  ['Màu phải ở dạng', 'color'],
  ['Ảnh phải là đường dẫn', 'image'],
  ['Loại khối không hỗ trợ', 'blockType'],
  ['Biến thể ', 'blockVariant'],
  ['Runtime v', 'feature'],
] as const;

/** Câu khai trong schema → câu theo ngôn ngữ của Portal. */
export function schemaText(message: string, t: Text): string {
  const key = SENTENCES.find(([start]) => message.startsWith(start))?.[1];
  if (key) return t(`check.schema.${key}`);
  // Câu tiếng Việt chưa có trong bảng: báo chung, không để lẫn hai thứ tiếng.
  return /[À-ỹđĐ]/.test(message) ? t('check.issue.invalid') : message;
}

/** Lỗi do Zod tự sinh (thiếu chữ, quá dài, ngoài khoảng). */
export function issueText(issue: z.core.$ZodRawIssue, t: Text): string {
  if (issue.code === 'invalid_type') {
    if (issue.input === undefined || issue.input === null) return t('check.issue.required');
    return issue.expected === 'number' || issue.expected === 'int' ? t('check.issue.number') : t('check.issue.invalid');
  }
  if (issue.code === 'too_small') {
    const n = Number(issue.minimum);
    if (issue.origin === 'string') return t('check.issue.required');
    return issue.origin === 'array' ? t('check.issue.minItems', { n }) : t('check.issue.min', { n });
  }
  if (issue.code === 'too_big') {
    const n = Number(issue.maximum);
    if (issue.origin === 'string') return t('check.issue.maxChars', { n });
    return issue.origin === 'array' ? t('check.issue.maxItems', { n }) : t('check.issue.max', { n });
  }
  return t('check.issue.invalid');
}
