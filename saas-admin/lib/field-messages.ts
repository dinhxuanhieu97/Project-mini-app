import type { Translate } from './i18n/messages';

type Field = HTMLInputElement | HTMLTextAreaElement;
export function fieldMessage(field: Pick<Field, 'validity' | 'type' | 'value' | 'maxLength'>, t: Translate) {
  const { validity: v, type, value } = field;
  if (v.valueMissing || (v.patternMismatch && !value.trim())) return t('common.field.missing');
  if (v.badInput && type === 'date') return t('common.field.date');
  if (v.typeMismatch && type === 'email') return t('common.field.email');
  if (v.tooLong) return t('common.field.tooLong', { max: field.maxLength });
  return t('common.field.format');
}

const isField = (el: unknown): el is Field => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Nghe ở cả trang, trả về hàm gỡ. */
export function watchFields(root: Document, t: Translate): () => void {
  const ours = new Set<Field>();
  const clear = (field: Field) => {
    if (ours.delete(field)) field.setCustomValidity('');
  };
  const onInvalid = (e: Event) => {
    const field = e.target;
    if (!isField(field) || (field.validity.customError && !ours.has(field))) return;
    field.setCustomValidity(fieldMessage(field, t));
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
    for (const field of ours) clear(field);
    root.removeEventListener('invalid', onInvalid, true);
    root.removeEventListener('input', onInput, true);
    root.removeEventListener('change', onInput, true);
    root.removeEventListener('click', onClick, true);
  };
}
