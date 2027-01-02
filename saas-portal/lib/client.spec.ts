import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { api, failMessage, MERCHANT_SUSPENDED } from './client';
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

  it('báo cho Shell khi cửa hàng vừa bị tạm ngưng và vẫn trả lỗi cho nơi gọi', async () => {
    const dispatchEvent = jest.fn();
    Object.assign(window, { dispatchEvent });
    const body = { code: 'MERCHANT_SUSPENDED', message: 'Cửa hàng đang bị tạm ngưng' };
    global.fetch = async () => new Response(JSON.stringify(body), { status: 403 });
    await expect(api('/api/proxy/manage/orders')).rejects.toMatchObject(body);
    expect(dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: MERCHANT_SUSPENDED }));
  });

  it('giữ câu API đã soạn: lỗi 4xx và lỗi 5xx có mã', () => {
    expect(failMessage(422, { message: 'Hết hàng' })).toBe('Hết hàng');
    expect(failMessage(502, { code: 'MAIL_FAILED', message: 'Chưa gửi được thư' })).toBe('Chưa gửi được thư');
    expect(failMessage(404, {})).toBeUndefined();
  });
});

describe('phản hồi đọc không được (S481)', () => {
  const realFetch = global.fetch;
  const messages = errors('vi');
  const replace = jest.fn();
  const reply = (status: number, body: BodyInit | null) => void (global.fetch = (async () => new Response(body, { status })) as typeof fetch);
  const broken = () => new ReadableStream({ start: (c) => c.error(new TypeError('terminated')) });

  beforeAll(() => Object.assign(global, { window: { location: { replace } } }));
  beforeEach(() => {
    replace.mockClear();
    setPage('vi', { errors: messages } as unknown as Messages);
  });
  afterEach(() => void (global.fetch = realFetch));
  afterAll(() => void delete (global as { window?: unknown }).window);

  it('204 và 2xx thân rỗng vẫn là thành công', async () => {
    reply(204, null);
    await expect(api('/api/proxy/a', { method: 'DELETE' })).resolves.toBeUndefined();
    reply(201, '');
    await expect(api('/api/proxy/a', { method: 'POST' })).resolves.toEqual({});
  });

  it.each([['cắt cụt', () => '[{"id":'], ['không phải JSON', () => '<html>'], ['đứt kết nối', broken]])('2xx %s khi đọc thì báo lỗi tải', async (_, body) => {
    reply(200, body());
    await expect(api('/api/proxy/a')).rejects.toMatchObject({ status: 200, code: 'BAD_RESPONSE', message: messages.unreadable });
  });

  it('yêu cầu ghi thì nhắc kiểm tra trước khi làm lại', async () => {
    reply(201, '{"id":');
    await expect(api('/api/proxy/a', { method: 'POST', json: {} })).rejects.toMatchObject({ code: 'BAD_RESPONSE', message: messages.unreadableWrite });
  });

  it('lỗi HTTP thân hỏng giữ mã trạng thái, 401 qua proxy vẫn về trang đăng nhập', async () => {
    reply(502, '<html>');
    await expect(api('/api/proxy/a')).rejects.toMatchObject({ status: 502, code: 'ERROR' });
    expect(replace).not.toHaveBeenCalled();
    reply(401, '{');
    await expect(api('/api/proxy/a')).rejects.toMatchObject({ status: 401 });
    expect(replace).toHaveBeenCalledWith('/login');
  });
});
