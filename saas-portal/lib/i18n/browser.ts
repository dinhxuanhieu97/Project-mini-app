/**
 * Chữ cho mã chạy ở trình duyệt nhưng nằm ngoài React (lời hỏi rời trang, lỗi mạng).
 * Một thẻ chỉ có một ngôn ngữ nên giữ chung là đủ. Máy chủ phục vụ nhiều người cùng lúc: không bao giờ ghi vào đây.
 */
import { createTranslator } from 'use-intl/core';
import type { Locale } from './locales';
import type { Messages, Namespace, T } from './messages';

let page: { locale: Locale; messages: Messages } | undefined;

export function setPage(locale: Locale, messages: Messages) {
  if (typeof window !== 'undefined') page = { locale, messages };
}

export function browserT<N extends Namespace>(namespace: N): T<N> {
  return createTranslator({ locale: page?.locale ?? 'vi', messages: page?.messages ?? {}, namespace, ...(page ? {} : { onError: () => undefined }) } as never) as unknown as T<N>;
}
