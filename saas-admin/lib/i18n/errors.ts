import { createTranslator } from 'use-intl/core';
import type { Locale } from './locales';
import vi from '../../messages/vi/errors.json';
import en from '../../messages/en/errors.json';
import zh from '../../messages/zh-CN/errors.json';

// API ngoài React chỉ cần nhóm lỗi, không tải các màn của hai ngôn ngữ còn lại.
const errors = { vi, en, 'zh-CN': zh };
export const errorText = (locale: Locale) => createTranslator({ locale, messages: errors[locale] });
