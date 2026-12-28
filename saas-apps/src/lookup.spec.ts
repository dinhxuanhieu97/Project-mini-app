import { CLOSED, NOT_FOUND, OFFLINE, checkLookup, forget, lookupDossier, lookupKey, parseSaved, remember, viDate } from './lookup';

const reply = (status: number, body: unknown) => (async () => ({ ok: status < 300, status, json: async () => body })) as unknown as typeof fetch;
const offline = (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch;
const dossier = {
  code: 'H56.241221-0001', procedureName: 'Cấp bản sao trích lục khai sinh', status: 'ready',
  receivedOn: '2026-12-21', dueOn: '2026-12-24', note: null, updatedAt: '2026-12-21T03:00:00.000Z',
};
const query = { code: 'h56.241221-0001', phoneLast4: '6789' };

describe('tra cứu hồ sơ: kiểm nhập', () => {
  it('báo đúng ô khi bỏ trống, mã sai dạng hoặc thiếu số', () => {
    expect(checkLookup({ code: '', phoneLast4: '' })).toEqual({ code: 'Nhập mã biên nhận', phoneLast4: 'Nhập đúng 4 số cuối điện thoại' });
    expect(Object.keys(checkLookup({ code: 'mã có dấu', phoneLast4: '6789' }))).toEqual(['code']);
    expect(Object.keys(checkLookup({ code: 'H56-0001', phoneLast4: '678' }))).toEqual(['phoneLast4']);
    expect(checkLookup({ code: ' h56 .0001 ', phoneLast4: '6789' })).toEqual({});
  });
});

describe('tra cứu hồ sơ: gọi máy chủ', () => {
  it('tìm thấy: trả hồ sơ và gửi bằng POST, không đưa mã vào đường dẫn', async () => {
    let url = '';
    let init: RequestInit | undefined;
    const fetchFn = (async (u: string, i: RequestInit) => {
      url = u;
      init = i;
      return { ok: true, status: 200, json: async () => dossier };
    }) as unknown as typeof fetch;
    expect(await lookupDossier('http://api.test/', 'm1', query, fetchFn)).toEqual({ ok: true, dossier });
    expect(url).toBe('http://api.test/v1/public/dossiers/lookup?merchantId=m1');
    expect(init?.method).toBe('POST');
    expect(url).not.toContain('6789');
  });

  it('không thấy, bị chặn, cửa hàng không mở, mất mạng: mỗi trường hợp một câu báo', async () => {
    const server = { code: 'DOSSIER_NOT_FOUND', message: 'Không tìm thấy hồ sơ khớp mã biên nhận và 4 số cuối điện thoại.' };
    expect(await lookupDossier('', 'm1', query, reply(404, server))).toEqual({ ok: false, kind: 'not_found', message: server.message, errors: {} });
    expect(await lookupDossier('', 'm1', query, reply(404, { code: 'DOSSIER_NOT_FOUND' }))).toMatchObject({ kind: 'not_found', message: NOT_FOUND });
    expect(await lookupDossier('', 'm1', query, reply(429, { code: 'TOO_MANY_LOOKUPS', message: 'Bạn đã tra quá nhiều lần.' })))
      .toMatchObject({ kind: 'limited', message: 'Bạn đã tra quá nhiều lần.' });
    expect(await lookupDossier('', 'm1', query, reply(404, { code: 'NOT_FOUND' }))).toMatchObject({ kind: 'closed', message: CLOSED });
    expect(await lookupDossier('', 'm1', query, reply(403, { code: 'FEATURE_DISABLED' }))).toMatchObject({ kind: 'closed', message: CLOSED });
    expect(await lookupDossier('', 'm1', query, offline)).toMatchObject({ kind: 'offline', message: OFFLINE });
    expect(await lookupDossier('', 'm1', query, reply(500, {}))).toMatchObject({ kind: 'offline' });
    expect(await lookupDossier('', 'm1', query, reply(200, { lạ: true }))).toMatchObject({ kind: 'offline' });
  });

  it('lỗi nhập từ máy chủ được gắn đúng ô', async () => {
    const r = await lookupDossier('', 'm1', query, reply(400, { message: 'Kiểm tra lại', issues: [{ path: ['phoneLast4'], message: 'Nhập đúng 4 số cuối điện thoại' }] }));
    expect(r).toEqual({ ok: false, kind: 'invalid', message: 'Kiểm tra lại', errors: { phoneLast4: 'Nhập đúng 4 số cuối điện thoại' } });
  });
});

describe('tra cứu hồ sơ: lưu trên máy', () => {
  const item = (code: string) => ({ code, phoneLast4: '1234', procedureName: 'Thủ tục ' + code });

  it('khóa riêng từng đơn vị, lần tra mới lên đầu, cùng mã thì thay, tối đa 5, xóa được', () => {
    expect(lookupKey('m1')).toBe('saas.lookup.m1');
    let list = [1, 2, 3, 4, 5, 6].reduce((acc, n) => remember(acc, item(`A${n}`)), [] as ReturnType<typeof item>[]);
    expect(list.map((x) => x.code)).toEqual(['A6', 'A5', 'A4', 'A3', 'A2']);
    list = remember(list, item('A3'));
    expect(list.map((x) => x.code)).toEqual(['A3', 'A6', 'A5', 'A4', 'A2']);
    expect(forget(list, 'A6').map((x) => x.code)).toEqual(['A3', 'A5', 'A4', 'A2']);
  });

  it('bỏ dữ liệu hỏng trong máy', () => {
    expect(parseSaved('{')).toEqual([]);
    expect(parseSaved([item('A1'), { code: 'B', phoneLast4: '12' }, null, 3])).toEqual([item('A1')]);
  });

  it('hiện ngày theo kiểu Việt Nam, không lệch múi giờ', () => {
    expect(viDate('2026-12-24')).toBe('24/12/2026');
  });
});
