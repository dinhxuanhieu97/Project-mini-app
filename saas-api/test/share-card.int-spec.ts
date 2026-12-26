import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TEST_LOOSE_LIMITS, createTestApp, publishDraft, registerShop, resetDb, setMerchantStatus } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('thẻ xem trước link cửa hàng (S479)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({ limits: TEST_LOOSE_LIMITS });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  type Shop = Awaited<ReturnType<typeof registerShop>>;
  const card = async (merchantId?: string) =>
    (await http.get('/v1/public/share-card').query(merchantId === undefined ? {} : { merchantId }).expect(200).expect('Content-Type', /text\/html/)).text;
  const upload = async (s: Shop) =>
    (await http.post('/v1/manage/media').set(s.h).set('Content-Type', 'image/png').send(PNG).expect(201)).body as { id: string; url: string };
  const banner = async (s: Shop, visible = true) => {
    const image = await upload(s);
    await http.post('/v1/manage/content/banner').set(s.h).send({ title: 'Khai trương', visible, imageId: image.id, data: {} }).expect(201);
    return image.url;
  };
  /** Lưu nháp: thay toàn bộ khối trang chủ, giữ phần còn lại của cấu hình. */
  const saveBlocks = async (s: Shop, blocks: object[]) => {
    const draft = (await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(200)).body;
    const config = { ...draft.config, pages: { ...draft.config.pages, home: { ...draft.config.pages.home, blocks } } };
    await http.put(`/v1/manage/apps/${s.appId}/draft`).set(s.h).send({ revision: draft.revision, config }).expect(200);
  };
  const header = (props: object, hidden = false) => ({ id: 'dau', type: 'header', variant: 'h1', hidden, props });
  const slide = { id: 'anh', type: 'banner', variant: '16:9', props: {} };
  const publish = (s: Shop) => publishDraft(http, s.appId, s.h);

  const fallback = () => card();

  it('trả tên, khẩu hiệu và ảnh bìa của bản đã xuất bản', async () => {
    const s = await registerShop(http, 'Tiệm Na');
    await saveBlocks(s, [header({ title: 'Tiệm Hoa Na', subtitle: 'Hoa tươi mỗi sáng' }), slide]);
    const url = await banner(s);
    await publish(s);
    const html = await card(s.merchantId);
    expect(html).toContain('<title>Tiệm Hoa Na</title>');
    expect(html).toContain('<meta property="og:title" content="Tiệm Hoa Na">');
    expect(html).toContain('<meta property="og:description" content="Hoa tươi mỗi sáng">');
    expect(html).toContain('<meta name="description" content="Hoa tươi mỗi sáng">');
    expect(html).toContain(`<meta property="og:image" content="${url}">`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  it('mã viết hoa trên link vẫn trỏ ảnh về đường dẫn chữ thường', async () => {
    const s = await registerShop(http);
    await saveBlocks(s, [header({ title: 'Viết hoa' }), slide]);
    const url = await banner(s);
    await publish(s);
    expect(await card(s.merchantId.toUpperCase())).toContain(`<meta property="og:image" content="${url}">`);
  });

  it('không lộ bản nháp sửa sau khi xuất bản', async () => {
    const s = await registerShop(http);
    await saveBlocks(s, [header({ title: 'Tên đã xuất bản' })]);
    await publish(s);
    await saveBlocks(s, [header({ title: 'Tên đang soạn', subtitle: 'Khẩu hiệu đang soạn' })]);
    const html = await card(s.merchantId);
    expect(html).toContain('Tên đã xuất bản');
    expect(html).not.toContain('đang soạn');
  });

  it('không có khối đầu trang đang hiện thì dùng tên cửa hàng và câu mặc định', async () => {
    const s = await registerShop(http, 'Quán Bà Tư');
    await saveBlocks(s, [header({ title: 'Tiêu đề đã ẩn', subtitle: 'Phụ đã ẩn' }, true)]);
    await publish(s);
    const html = await card(s.merchantId);
    expect(html).toContain('<title>Quán Bà Tư</title>');
    expect(html).not.toContain('đã ẩn');
    expect(html).toContain('og:description');
    expect(html).not.toContain('og:image');
  });

  it('không có banner đang hiện thì dùng logo cửa hàng', async () => {
    const s = await registerShop(http);
    await saveBlocks(s, [header({ title: 'Có logo' }), slide]);
    const hidden = await banner(s, false);
    const logo = await upload(s);
    await http.put('/v1/manage/profile').set(s.h).send({ logoId: logo.id }).expect(200);
    await publish(s);
    const html = await card(s.merchantId);
    expect(html).toContain(`<meta property="og:image" content="${logo.url}">`);
    expect(html).toContain('<meta name="twitter:card" content="summary">');
    expect(html).not.toContain(hidden);
  });

  it('bản xuất bản không có khối banner thì không lấy ảnh banner', async () => {
    const s = await registerShop(http);
    await saveBlocks(s, [header({ title: 'Không banner' })]);
    const url = await banner(s);
    await publish(s);
    expect(await card(s.merchantId)).not.toContain(url);
  });

  it('escape chữ của cửa hàng', async () => {
    const s = await registerShop(http);
    await saveBlocks(s, [header({ title: '"><script>x()</script>', subtitle: `<!--# include virtual="/x" --> & 'a'` })]);
    await publish(s);
    const html = await card(s.merchantId);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<!--');
    expect(html).toContain('content="&quot;&gt;&lt;script&gt;x()&lt;/script&gt;"');
    expect(html).toContain('&amp; &#39;a&#39;');
  });

  it('mã sai, thiếu, cửa hàng không tồn tại, chưa xuất bản hay bị khóa đều trả thẻ mặc định giống nhau', async () => {
    const unpublished = await registerShop(http, 'Chưa mở');
    const locked = await registerShop(http, 'Bị khóa');
    await publish(locked);
    await setMerchantStatus(locked.merchantId, 'suspended');
    const expected = await fallback();
    expect(expected).toContain('<title>Mini App</title>');
    for (const id of ['', 'rac', randomUUID(), unpublished.merchantId, locked.merchantId]) expect(await card(id)).toBe(expected);
  });

  it('không lấy ảnh của cửa hàng khác', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    await saveBlocks(a, [header({ title: 'Shop A' }), slide]);
    await publish(a);
    const url = await banner(b);
    const html = await card(a.merchantId);
    expect(html).not.toContain(url);
    expect(html).not.toContain('Shop B');
  });
});
