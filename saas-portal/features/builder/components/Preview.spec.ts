import { AppConfig, defaultAppConfig } from '@saas/schema';
import { createElement } from 'react';
import type { Locale } from '../../../lib/i18n/locales';
import { renderText } from '../../../lib/i18n/testing';
import { newBlock, withBlocks } from '../lib/builder';

// Jest không đọc được CSS mà khung xem trước mang theo.
for (const script of ['vietnamese', 'latin']) for (const weight of [400, 500, 600, 700]) jest.doMock(`@fontsource/be-vietnam-pro/${script}-${weight}.css`, () => ({}));
jest.doMock('@saas/blocks/src/blocks.css', () => ({}));
const { Preview } = require('./Preview') as typeof import('./Preview');

const base = AppConfig.parse(defaultAppConfig('Shop A'));
const config = withBlocks(base, [newBlock('header', [], 'Shop A'), newBlock('cta', [], 'Shop A')]);
const render = (locale: Locale) => renderText(createElement(Preview, { config }), locale);

describe('khung xem trước khi Portal ở ngôn ngữ khác', () => {
  it('chỉ báo "khách vẫn thấy tiếng Việt" khi Portal không ở tiếng Việt', () => {
    expect(render('en')).toContain('Vietnamese');
    expect(render('zh-CN')).toContain('越南语');
    expect(render('vi')).not.toMatch(/tiếng Việt/i);
  });

  it.each(['en', 'zh-CN'] as const)('%s: chữ của Mini App trong khung giữ tiếng Việt', (locale) => {
    expect(render(locale)).toContain('Đặt lịch hôm nay');
  });
});
