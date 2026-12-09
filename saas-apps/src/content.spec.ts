import { loadContent } from './content';

const ID = '0190a5f2-0000-7000-8000-000000000001';
const empty = { banners: [], services: [], promotions: [], news: [] };
const fake = (status: number, body: unknown) =>
  (async () => ({ ok: status === 200, status, json: async () => body }) as Response) as unknown as typeof fetch;

describe('loadContent', () => {
  it('chuyển ngày sang dd/mm/yyyy', async () => {
    const data = await loadContent('http://api', ID, fake(200, { ...empty, news: [{ id: ID, title: 'Tin', publishedAt: '2026-11-28' }] }));
    expect(data?.news?.[0]?.date).toBe('28/11/2026');
  });

  it('loại dữ liệu có liên kết ra ngoài hoặc ảnh giao thức lạ', async () => {
    const link = { ...empty, banners: [{ id: ID, title: 'x', link: { kind: 'url', url: 'https://evil.example' } }] };
    const img = { ...empty, banners: [{ id: ID, title: 'x', imageUrl: 'javascript:alert(1)' }] };
    expect(await loadContent('http://api', ID, fake(200, link))).toBeUndefined();
    expect(await loadContent('http://api', ID, fake(200, img))).toBeUndefined();
  });

  it('lỗi API hoặc mạng không ném ra ngoài', async () => {
    expect(await loadContent('http://api', ID, fake(500, {}))).toBeUndefined();
    const boom = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await loadContent('http://api', ID, boom)).toBeUndefined();
  });
});
