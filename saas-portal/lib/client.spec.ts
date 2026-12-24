import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { api, failMessage } from './client';
import { setPage } from './i18n/browser';
import type { Locale } from './i18n/locales';
import type { Messages } from './i18n/messages';

const errors = (locale: Locale) => JSON.parse(readFileSync(join(__dirname, `../messages/${locale}/errors.json`), 'utf8'));
const RAW = { statusCode: 500, message: 'Internal server error' };

describe('câu lỗi từ API (S462)', () => {
  const realFetch = global.fetch;
  beforeAll(() => Object.assign(global, { window: {} }));
  afterEach(() => void (global.fetch = realFetch));
  afterAll(() => void delete (global as { window?: unknown }).window);

  it.each(['vi', 'en', 'zh-CN'] as const)('%s: lỗi 500 hiện câu đã dịch, không hiện câu của máy chủ', async (locale) => {
    const messages = errors(locale);
    setPage(locale, { errors: messages } as unknown as Messages);
    global.fetch = (async () => new Response(JSON.stringify(RAW), { status: 500 })) as typeof fetch;
    await expect(api('/api/proxy/manage/orders')).rejects.toMatchObject({ status: 500, code: 'ERROR', message: messages.upstream });
  });

  it('giữ câu API đã soạn: lỗi 4xx và lỗi 5xx có mã', () => {
    expect(failMessage(422, { message: 'Hết hàng' })).toBe('Hết hàng');
    expect(failMessage(502, { code: 'MAIL_FAILED', message: 'Chưa gửi được thư' })).toBe('Chưa gửi được thư');
    expect(failMessage(404, {})).toBeUndefined();
  });
});
