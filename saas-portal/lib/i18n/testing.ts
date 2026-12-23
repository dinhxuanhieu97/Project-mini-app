import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Locale } from './locales';
import { messagesOf } from './messages';
import { I18nProvider } from './provider';

/** Vẽ component có dùng `useTranslations` trong test. */
export const renderText = (node: ReactElement, locale: Locale = 'vi') =>
  renderToStaticMarkup(createElement(I18nProvider, { locale, messages: messagesOf(locale) }, node));
