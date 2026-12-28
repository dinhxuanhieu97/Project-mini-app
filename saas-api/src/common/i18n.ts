/**
 * Câu lỗi theo ngôn ngữ người dùng Portal (ADR-006). Mã vẫn viết câu tiếng Việt; bảng dịch tra theo chính câu đó.
 * Chỉ đọc header `x-locale` do Portal gửi, không đọc `Accept-Language`: Mini App gọi thẳng API và luôn là tiếng Việt.
 */
import type { NextFunction, Request, Response } from 'express';
import { SENTENCES } from './i18n-sentences';
import { UserLocale, requestLocale } from './mail-text';

export type ApiLocale = 'en' | 'zh-CN';
const COLUMN: Record<ApiLocale, 1 | 2> = { en: 1, 'zh-CN': 2 };

export const apiLocale = (header: unknown): ApiLocale | null => (header === 'en' || header === 'zh-CN' ? header : null);

/** `{ten}` giữ nguyên, `{#so}` viết lại dấu ngăn hàng nghìn, `{@cau}` là một câu khác cũng cần dịch. */
const HOLE = /\{([#@]?)(\w+)\}/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Câu bỏ tên chỗ trống, để so câu trong mã với câu trong bảng. */
export const shapeOf = (sentence: string) => sentence.replace(/\{[#@]?\w*\}/g, '{}');

const EXACT = new Map(SENTENCES.map((row) => [row[0], row]));

interface Pattern {
  re: RegExp;
  holes: { kind: string; name: string }[];
  row: readonly [string, string, string];
}
// Câu nhiều chữ cố định đứng trước, để câu chung chung không nuốt câu cụ thể.
const PATTERNS: Pattern[] = SENTENCES.filter(([vi]) => /\{/.test(vi))
  .sort((a, b) => shapeOf(b[0]).length - shapeOf(a[0]).length)
  .map((row) => {
    const holes = [...row[0].matchAll(HOLE)].map((m) => ({ kind: m[1]!, name: m[2]! }));
    const fixed = row[0].split(/\{[#@]?\w+\}/).map(escape);
    return { row, holes, re: new RegExp(`^${fixed.reduce((a, b, i) => `${a}${holes[i - 1]!.kind === '#' ? '(\\d[\\d.]*)' : '(.+?)'}${b}`)}$`, 's') };
  });

/** Câu không có trong bảng thì giữ nguyên tiếng Việt. */
export function translate(text: string, locale: ApiLocale): string {
  const exact = EXACT.get(text);
  if (exact) return exact[COLUMN[locale]];
  for (const { re, holes, row } of PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const values = new Map(
      holes.map((h, i) => {
        const v = m[i + 1]!;
        return [h.name, h.kind === '#' ? Number(v.replace(/\./g, '')).toLocaleString('en-US') : h.kind === '@' ? translate(v, locale) : v];
      }),
    );
    return row[COLUMN[locale]].replace(HOLE, (_, _kind, name: string) => values.get(name)!);
  }
  return text;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const withMessage = (locale: ApiLocale) => (v: unknown) => (isObject(v) && typeof v.message === 'string' ? { ...v, message: translate(v.message, locale) } : v);

/** Dịch câu báo của một phản hồi: lỗi chuẩn, lỗi từng dòng khi nhập file, lỗi gửi thư đã lưu. Phần khác không đụng tới. */
export function translateBody(body: unknown, status: number, locale: ApiLocale): unknown {
  if (!isObject(body)) return body;
  const each = withMessage(locale);
  if (status >= 400) return { ...(each(body) as Json), ...(Array.isArray(body.issues) ? { issues: body.issues.map(each) } : {}) };
  if (Array.isArray(body.errors)) return { ...body, errors: body.errors.map(each) };
  if (isObject(body.settings) && typeof body.settings.lastError === 'string') {
    return { ...body, settings: { ...body.settings, lastError: translate(body.settings.lastError, locale) } };
  }
  return body;
}

/** Bọc `res.json` để mọi đường báo lỗi (guard, bộ lọc riêng, giới hạn tần suất) đi qua một chỗ. */
export function localizeErrors(req: Request, res: Response, next: NextFunction) {
  const locale = apiLocale(req.headers['x-locale']);
  if (locale) {
    const json = res.json.bind(res);
    res.json = (body: unknown) => json(translateBody(body, res.statusCode, locale));
  }
  const asked = UserLocale.safeParse(req.headers['x-locale']);
  if (asked.success) requestLocale.run(asked.data, next);
  else next();
}
