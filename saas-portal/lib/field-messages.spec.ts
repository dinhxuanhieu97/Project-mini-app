import { createTranslator } from 'use-intl/core';
import { fieldMessage } from './field-messages';
import type { Locale } from './i18n/locales';
import { messagesOf, type T } from './i18n/messages';

const say = (validity: Partial<ValidityState>, field: object = {}, locale: Locale = 'vi') =>
  fieldMessage(
    { type: 'text', value: '', min: '', max: '', minLength: -1, maxLength: -1, pattern: '', ...field, validity },
    createTranslator({ locale, messages: messagesOf(locale), namespace: 'common' } as never) as unknown as T<'common'>,
    locale,
  );

describe('câu nhắc ở ô nhập', () => {
  it('theo ngôn ngữ Portal', () => {
    expect(say({ valueMissing: true })).toBe('Chưa nhập ô này.');
    expect(say({ valueMissing: true }, {}, 'en')).toBe('Please fill this in.');
    expect(say({ valueMissing: true }, {}, 'zh-CN')).toBe('请填写此项。');
    expect(say({ typeMismatch: true }, { type: 'email', value: 'a' })).toBe('Email chưa đúng. Ví dụ: ten@gmail.com');
    expect(say({ tooShort: true }, { value: 'ngan', minLength: 10 })).toBe('Cần ít nhất 10 ký tự, bạn mới nhập 4.');
  });

  it('mẫu chữ số nói rõ cần mấy số; toàn dấu cách coi như chưa nhập', () => {
    expect(say({ patternMismatch: true }, { value: '12', pattern: '\\d{6}' })).toBe('Nhập đủ 6 chữ số.');
    expect(say({ patternMismatch: true }, { value: '  ', pattern: '.*\\S.*' })).toBe('Chưa nhập ô này.');
  });

  it('ngày và số viết theo ngôn ngữ', () => {
    expect(say({ rangeUnderflow: true }, { type: 'date', min: '2026-12-05' })).toBe('Chọn từ ngày 5/12/2026 trở đi.');
    expect(say({ rangeOverflow: true }, { type: 'number', max: '1000000' })).toBe('Nhập tối đa 1.000.000.');
    expect(say({ rangeOverflow: true }, { type: 'number', max: '1000000' }, 'en')).toBe('Enter 1,000,000 or less.');
    expect(say({ badInput: true }, { type: 'time' })).toBe('Chọn đủ giờ và phút.');
    expect(say({ stepMismatch: true }, { type: 'number' })).toBe('Nhập số tròn, không có phần lẻ.');
  });
});
