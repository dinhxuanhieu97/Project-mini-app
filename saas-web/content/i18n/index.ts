import { en } from './en';
import type { Locale } from './locales';
import { vi, type Dictionary } from './vi';
import { zhCN } from './zh-CN';

export type { Dictionary } from './vi';
export { fill } from './fill';

const dictionaries: Record<Locale, Dictionary> = { vi, en, 'zh-CN': zhCN };

export const dictionary = (locale: Locale) => dictionaries[locale];
