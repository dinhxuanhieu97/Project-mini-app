import type { TemplateView } from '@saas/schema';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAW, translator } from '../../../lib/i18n/messages';
import { SWITCH_PATH, afterLogin, filterTemplates, industries, industryKey, relatedTemplates, templateDemoLink, templateFacts, templateText } from './templates';

const vi = translator('vi', 'templates');
const t = (name: string, industry: string, content: Partial<TemplateView['content']> = {}) =>
  ({
    slug: name,
    name,
    industry,
    summary: '',
    config: {
      navigation: { items: [{ page: 'home', label: 'Trang chủ' }, { page: 'cart', label: 'Giỏ hàng' }] },
      pages: { home: { blocks: [{ type: 'header' }, { type: 'banner' }, { type: 'category_grid' }, { type: 'product_grid' }] } },
    },
    content: { banners: [{}], services: [], promotions: [{}], news: [], categories: [], products: [], ...content },
  }) as unknown as TemplateView;

const list = [t('Mộc Hương Spa', 'Spa / Salon'), t('Chợ Xanh Mini', 'Siêu thị'), t('Bếp Góc Phố', 'F&B')];

describe('Kho mẫu', () => {
  it('tìm theo tên hoặc ngành, không phân biệt dấu', () => {
    expect(filterTemplates(list, 'sieu thi', null).map((x) => x.name)).toEqual(['Chợ Xanh Mini']);
    expect(filterTemplates(list, 'bep goc', null).map((x) => x.name)).toEqual(['Bếp Góc Phố']);
    expect(filterTemplates(list, 'ĐƯỜNG', null)).toEqual([]);
    expect(filterTemplates(list, '  ', null)).toHaveLength(3);
  });

  it('chip ngành kết hợp với ô tìm', () => {
    expect(industries([...list, t('Khác', 'F&B')])).toEqual(['Spa / Salon', 'Siêu thị', 'F&B']);
    expect(filterTemplates(list, '', 'F&B')).toHaveLength(1);
    expect(filterTemplates(list, 'spa', 'F&B')).toEqual([]);
  });

  it('tóm tắt những gì mẫu có sẵn', () => {
    const facts = templateFacts(t('a', 'b', { products: [{}, {}] as never, categories: [{}] as never }), vi);
    expect(facts).toEqual({
      blocks: ['Danh mục', 'Sản phẩm'],
      navigation: 'Trang chủ · Giỏ hàng',
      sample: '2 sản phẩm, 1 danh mục, 1 banner, 1 ưu đãi. Bạn sửa hoặc xóa được.',
    });
    const twoRows = t('a', 'b');
    twoRows.config = { pages: { home: { blocks: [{ type: 'product_grid' }, { type: 'promotion' }, { type: 'product_grid' }] } }, navigation: { items: [] } } as never;
    expect(templateFacts(twoRows, vi).blocks).toEqual(['Sản phẩm', 'Ưu đãi']);
    expect(templateFacts(t('a', 'b', { services: [{}] as never }), vi).sample).toMatch(/^1 dịch vụ, 1 banner/);
  });

  it('chỉ quay lại trang tạo cửa hàng của mẫu hoặc trang Đổi mẫu sau khi đăng nhập', () => {
    expect(afterLogin('/kho-mau/spa/tao')).toBe('/kho-mau/spa/tao');
    // Link cũ (email, trang đã lưu) vẫn đi tiếp tới đúng mẫu; Next chuyển /mau/* sang /kho-mau/*.
    expect(afterLogin('/mau/spa/tao')).toBe('/mau/spa/tao');
    expect(afterLogin(SWITCH_PATH)).toBe('/kho-mau?doi=1');
    for (const bad of [null, '', '/kho-mau', '/kho-mau?doi=2', '/kho-mau?doi=1&x=1', '//evil.test/kho-mau?doi=1', '//evil.test', 'https://evil.test/kho-mau/spa/tao', '/kho-mau/spa/tao?x=1', '/kho-mau/../tao', '/mau/spa/tao?x=1', '/mau/../tao', '/orders']) expect(afterLogin(bad)).toBe('/');
  });
});

describe('xem mẫu trên điện thoại (S336)', () => {
  it('link mở Mini App ở chế độ xem mẫu', () => {
    expect(templateDemoLink('https://app.test/', 'spa')).toBe('https://app.test/?mau=spa');
    expect(templateDemoLink('http://localhost:5173', 'tiem-la-lanh')).toBe('http://localhost:5173/?mau=tiem-la-lanh');
  });

  it('mẫu gợi ý: cùng ngành trước, không có chính nó, tối đa 3', () => {
    const a = t('A', 'Y tế');
    const list = [t('B', 'Spa'), a, t('C', 'Y tế'), t('D', 'Spa'), t('E', 'Y tế')];
    expect(relatedTemplates(list, a).map((x) => x.name)).toEqual(['C', 'E', 'B']);
    expect(relatedTemplates([a], a)).toEqual([]);
  });
});

describe('tên mẫu theo ngôn ngữ của Portal', () => {
  /** Danh mục mẫu của API: nguồn của tên, ngành và mô tả tiếng Việt. */
  const read = (f: string) => readFileSync(join(__dirname, `../../../../saas-api/src/templates/${f}.ts`), 'utf8');
  const main = read('catalog');
  /** Mẫu khai ở file riêng đều được `catalog.ts` import. */
  const source = [main, ...[...main.matchAll(/^import \{ \w+ \} from '\.\/([\w-]+)';$/gm)].map((m) => read(m[1]!))].join('\n');
  const api = [...source.matchAll(/slug: '([^']+)', name: '([^']+)', industry: '([^']+)'[\s\S]*?summary:\s*'([^']+)'/g)].map(([, slug, name, industry, summary]) => ({ slug, name, industry, summary }) as TemplateView);

  it('bộ chữ có đủ mẫu của API; tiếng Việt khớp từng chữ', () => {
    expect(api.length).toBe([...source.matchAll(/slug: '[^']+', name: /g)].length);
    const { catalog, industry } = (RAW.vi as unknown as { templates: { catalog: object; industry: object } }).templates;
    expect(catalog).toEqual(Object.fromEntries(api.map(({ slug, name, summary }) => [slug, { name, summary }])));
    expect(industry).toEqual(Object.fromEntries(api.map((x) => [industryKey(x.industry), x.industry])));
  });

  it('tiếng khác đổi theo slug; mẫu chưa có bản dịch và tiếng Việt dùng chữ API', () => {
    const en = translator('en', 'templates');
    for (const x of api) expect(`${templateText(x, 'en', en).industry} ${templateText(x, 'en', en).summary}`).not.toMatch(/[À-ỹđĐ]/);
    const fresh = { slug: 'mau-moi', name: 'Mẫu mới', industry: 'Ngành mới', summary: 'Mô tả' } as TemplateView;
    expect(templateText(fresh, 'en', en)).toEqual({ name: 'Mẫu mới', industry: 'Ngành mới', summary: 'Mô tả' });
    expect(templateText({ ...api[0]!, name: 'Tên API vừa đổi' }, 'vi', vi).name).toBe('Tên API vừa đổi');
  });

  it('tìm được bằng cả tên gốc lẫn tên dịch', () => {
    const en = translator('en', 'templates');
    const find = (q: string) => filterTemplates(api, q, null, (x) => templateText(x, 'en', en)).map((x) => x.industry);
    expect(new Set(find('bat dong san'))).toEqual(new Set(['Bất động sản']));
    expect(new Set(find('real estate'))).toEqual(new Set(['Bất động sản']));
  });
});
