/**
 * Nhóm chữ lớn chỉ gửi cho trang cần tới. Layout gốc gửi phần còn lại; trang cần thêm thì bọc nội dung
 * trong `PageMessages`. Chỉ dùng ở máy chủ.
 */
import type { Locale } from './locales';
import { messagesOf, type Messages } from './messages';

/** Chữ mọi trang đều nhận. Kiểu vẫn là `Messages` để `useTranslations` kiểm khóa; thiếu nhóm nào thì trang tự nạp. */
export function baseMessages(locale: Locale): Messages {
  const { builder: _builder, templates: _templates, home: _home, ...rest } = messagesOf(locale);
  return rest as Messages;
}

export const homeMessages = (locale: Locale) => ({ home: messagesOf(locale).home });
export const builderMessages = (locale: Locale) => ({ builder: messagesOf(locale).builder });
export const templateMessages = (locale: Locale) => ({ templates: messagesOf(locale).templates });

/** Tổng quan: khung xem trước, mã xem thử, hộp xuất bản và thẻ ảnh mẫu. */
export function overviewMessages(locale: Locale): Partial<Messages> {
  const { builder, templates } = messagesOf(locale);
  // `list`, `move`, `tools`: nút trên khối của khung xem trước, Tổng quan không hiện nhưng component là một.
  const { preview, phone, publish, diff, block, list, move, tools } = builder;
  return { builder: { preview, phone, publish, diff, block, list, move, tools } as Messages['builder'], templates: { images: templates.images } as Messages['templates'] };
}
