/**
 * Câu lỗi khi kiểm bản nháp ngay trong trình duyệt, viết cho chủ tiệm đọc (S394).
 * `@saas/schema` dùng chung với Mini App nên giữ câu gốc; ở đây tra theo đầu câu (ADR-006).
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
  // Câu nào ra tới đây mà không có trong bảng thì là câu của `issueText`, hoặc câu schema mới: test chặn trường hợp sau.
  return key ? t(`check.schema.${key}`) : message;
}

/** Lỗi do Zod tự sinh (thiếu chữ, quá dài, ngoài khoảng). */
export function issueText(issue: z.core.$ZodRawIssue, t: Text): string {
  if (issue.code === 'invalid_type') {
    if (issue.expected === 'number' || issue.expected === 'int') return t('check.issue.number');
    return issue.expected === 'string' && (issue.input === undefined || issue.input === null) ? t('check.issue.required') : t('check.issue.invalid');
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
  return t(issue.code === 'unrecognized_keys' ? 'check.issue.unknown' : 'check.issue.invalid');
}
