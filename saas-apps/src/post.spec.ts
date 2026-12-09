import { loadPost } from './post';

const ID = '0190a5f2-0000-7000-8000-000000000001';
const fake = (status: number, body: unknown) =>
  (async () => ({ ok: status === 200, status, json: async () => body }) as Response) as unknown as typeof fetch;

describe('loadPost', () => {
  it('trả bài viết với ngày dd/mm/yyyy', async () => {
    const r = await loadPost('http://api/', ID, ID, fake(200, { id: ID, title: 'Tin', body: 'Nội dung', publishedAt: '2026-11-28' }));
    expect(r).toEqual({ ok: true, post: { id: ID, title: 'Tin', body: 'Nội dung', date: '28/11/2026' } });
  });

  it('404 là bài không còn; lỗi máy chủ, mạng hay dữ liệu lạ là lỗi tải', async () => {
    expect(await loadPost('http://api', ID, ID, fake(404, {}))).toEqual({ ok: false, reason: 'gone' });
    expect(await loadPost('http://api', ID, ID, fake(500, {}))).toEqual({ ok: false, reason: 'error' });
    expect(await loadPost('http://api', ID, ID, fake(200, { id: ID, title: 'x', publishedAt: '2026-11-28', imageUrl: 'javascript:alert(1)' }))).toEqual({ ok: false, reason: 'error' });
    const boom = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await loadPost('http://api', ID, ID, boom)).toEqual({ ok: false, reason: 'error' });
  });
});
