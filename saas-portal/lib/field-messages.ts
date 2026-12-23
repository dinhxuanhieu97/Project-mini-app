/**
 * Câu nhắc khi ô bị bỏ trống hoặc sai định dạng (S403). Trình duyệt tự kiểm và tự hiện bong bóng, nhưng chữ
 * theo ngôn ngữ của trình duyệt, không theo Portal. Ở đây thay chữ một lần cho mọi form; form có `noValidate` tự lo.
 */
import { browserT } from './i18n/browser';
import { createFormat } from './i18n/format';
import type { Locale } from './i18n/locales';
import type { T } from './i18n/messages';

type Field = HTMLInputElement | HTMLTextAreaElement;
/** `textarea` không có `min`, `max`, `pattern`. */
type Checked = Pick<Field, 'type' | 'value' | 'minLength' | 'maxLength'> & Partial<Pick<HTMLInputElement, 'min' | 'max' | 'pattern'>> & { validity: Partial<ValidityState> };

export function fieldMessage(field: Checked, t: T<'common'>, locale: Locale): string {
  const { validity: v, type, value } = field;
  if (v.valueMissing) return t(type === 'checkbox' ? 'field.check' : 'field.missing');
  if (v.badInput) return t(type === 'date' ? 'field.date' : type === 'time' ? 'field.time' : 'field.number');
  if (v.typeMismatch) return t(type === 'email' ? 'field.email' : type === 'url' ? 'field.url' : 'field.format');
  if (v.tooShort) return t('field.tooShort', { min: field.minLength, now: value.length });
  if (v.tooLong) return t('field.tooLong', { max: field.maxLength });
  if (v.patternMismatch) {
    if (!value.trim()) return t('field.missing');
    const digits = /^\\d\{(\d+)\}$/.exec(field.pattern ?? '');
    return digits ? t('field.digits', { count: Number(digits[1]) }) : t('field.format');
  }
  const { day, number } = createFormat(locale);
  const limit = (raw: string) => (type === 'date' ? day(raw) : type === 'number' ? number(Number(raw)) : raw);
  if (v.rangeUnderflow) return t(type === 'date' ? 'field.minDate' : 'field.min', { min: limit(field.min ?? '') });
  if (v.rangeOverflow) return t(type === 'date' ? 'field.maxDate' : 'field.max', { max: limit(field.max ?? '') });
  if (v.stepMismatch && type === 'number') return t('field.whole');
  return t('field.format');
}

const isField = (el: unknown): el is Field => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Nghe ở cả trang, trả về hàm gỡ. Ô chọn (`SelectMenu`) đã tự báo ngay dưới nút nên bỏ qua. */
export function watchFields(root: Document): () => void {
  const ours = new Set<Field>();
  const clear = (field: Field) => {
    if (ours.delete(field)) field.setCustomValidity('');
  };
  const onInvalid = (e: Event) => {
    const field = e.target;
    if (!isField(field) || (field.validity.customError && !ours.has(field))) return;
    field.setCustomValidity(fieldMessage(field, browserT('common'), root.documentElement.lang as Locale));
    ours.add(field);
  };
  // Đặt câu nhắc cũng là đánh dấu ô còn sai, nên phải gỡ trước khi trình duyệt kiểm lại: lúc gõ, và lúc bấm gửi
  // (nút cộng trừ, điền từ mã đổi giá trị mà không phát `input`). Enter trong ô cũng phát `click` ở nút gửi.
  const onInput = (e: Event) => isField(e.target) && clear(e.target);
  const onClick = (e: Event) => {
    const form = (e.target as Element | null)?.closest?.('button, input[type=submit]') && (e.target as Element).closest('form');
    if (form) for (const field of [...ours]) if (field.form === form) clear(field);
  };
  root.addEventListener('invalid', onInvalid, true);
  root.addEventListener('input', onInput, true);
  root.addEventListener('change', onInput, true);
  root.addEventListener('click', onClick, true);
  return () => {
    root.removeEventListener('invalid', onInvalid, true);
    root.removeEventListener('input', onInput, true);
    root.removeEventListener('change', onInput, true);
    root.removeEventListener('click', onClick, true);
  };
}
