import { BLOCK_DEFINITIONS, BLOCK_TYPES, validateAppConfig, defaultAppConfig } from '@saas/schema';
import { z } from 'zod';
import { LOCALES } from '../../../lib/i18n/locales';
import { RAW, translator } from '../../../lib/i18n/messages';
import { blockMeta, newBlock } from './builder';
import { FORM, deriveForm } from './schema-form';

const shape = (t: (typeof BLOCK_TYPES)[number]) => z.toJSONSchema(BLOCK_DEFINITIONS[t].props, { io: 'input', unrepresentable: 'any' }) as {
  properties: Record<string, { type?: string; properties?: object; const?: unknown }>;
};
const vi = translator('vi', 'builder');
const SKIPPED = new Set(['style']);

const flat = (tree: object, prefix = ''): Record<string, string> =>
  Object.assign({}, ...Object.entries(tree).map(([k, v]) => (typeof v === 'string' ? { [prefix + k]: v } : flat(v, `${prefix}${k}.`))));

describe('form sinh từ props của khối', () => {
  it.each(BLOCK_TYPES)('%s: mọi thuộc tính của schema đều có trường form hoặc được loại ra có chủ đích', (t) => {
    const keys = new Set(deriveForm(t, vi).fields.map((f) => f.key));
    const omitted = new Set(FORM[t]?.omit ?? []);
    for (const [name, j] of Object.entries(shape(t).properties)) {
      if (SKIPPED.has(name) || j.const !== undefined || j.type === 'array') continue;
      if (j.type === 'object') {
        for (const sub of Object.keys(j.properties ?? {})) expect(keys.has(`${name}.${sub}`) || omitted.has(`${name}.${sub}`)).toBe(true);
      } else expect(keys.has(name) || omitted.has(name)).toBe(true);
    }
  });

  describe.each(LOCALES)('nhãn ở %s', (locale) => {
    const text = translator(locale, 'builder');
    it.each(BLOCK_TYPES)('%s: mọi trường, mọi lựa chọn có nhãn (không rơi về tên thuộc tính)', (t) => {
      const d = deriveForm(t, text);
      for (const f of [...d.fields, ...(d.items?.fields ?? [])]) {
        expect(f.label).not.toBe(f.key);
        if (f.type === 'select' && !f.numeric) for (const [value, label] of f.options) expect(label).not.toBe(value);
      }
    });
  });

  it('khối có danh sách mục được vẽ từ schema của mục, giới hạn lấy từ schema', () => {
    expect(blockMeta('quick_actions', vi).items).toMatchObject({ label: 'Nút', max: 16 });
    expect(blockMeta('benefits', vi).items).toMatchObject({ label: 'Cam kết', max: 6 });
    // S27: quick_actions items có thêm 'image' field cho iconUrl
    expect(blockMeta('quick_actions', vi).items!.fields.map((f) => f.type)).toEqual(['text', 'icon', 'image', 'link', 'bool']);
    expect(blockMeta('header', vi).items).toBeUndefined();
  });

  it('giới hạn, mặc định và bắt buộc đi theo schema', () => {
    const num = (t: (typeof BLOCK_TYPES)[number], key: string) => deriveForm(t, vi).fields.find((f) => f.key === key);
    expect(num('news', 'limit')).toMatchObject({ type: 'number', min: 1, max: 10, default: 5 });
    expect(num('category_grid', 'limit')).toMatchObject({ max: 20, default: 8 });
    expect(num('banner', 'intervalMs')).toMatchObject({ min: 2000, max: 15000, default: 4000 });
    expect(num('header', 'title')).toMatchObject({ required: true, max: 120 });
    expect(num('header', 'subtitle')).toMatchObject({ required: false });
    expect(num('header', 'showSearch')).toMatchObject({ type: 'bool', default: true });
    expect(num('cta_oa', 'description')).toMatchObject({ type: 'textarea', max: 500 });
    expect(num('quick_actions', 'columns')).toMatchObject({ type: 'select', numeric: true, default: '4' });
    expect(num('product_grid', 'source.kind')?.type).toBe('select');
    expect(num('product_grid', 'source.categoryId')).toMatchObject({ type: 'category', showWhen: ['source.kind', 'category'] });
  });

  it('thuộc tính trước đây thiếu ở form (đã có trong khối) nay hiện ra', () => {
    expect(blockMeta('product_grid', vi).fields.map((f) => f.key)).toContain('showSold');
    expect(blockMeta('service_grid', vi).fields.map((f) => f.key)).toContain('showRating');
  });

  it('khối dịch vụ không cho chọn danh mục; thứ tự của khối OA giữ như cũ', () => {
    expect(blockMeta('service_grid', vi).fields.map((f) => f.key)).toEqual(['title', 'hideTitle', 'hideSeeAll', 'source.limit', 'showRating']);
    // S101: logo khối OA lấy từ logo cửa hàng
    expect(blockMeta('cta_oa', vi).fields.map((f) => f.key)).toEqual(['title', 'subtitle', 'description', 'buttonLabel', 'action']);
  });

  it('khối mới tạo từ form vẫn hợp lệ với schema', () => {
    for (const t of BLOCK_TYPES) {
      const cfg = defaultAppConfig('Shop');
      cfg.pages.home.blocks = [newBlock(t, [], 'Shop') as never];
      expect(validateAppConfig(cfg).ok).toBe(true);
    }
  });

  it('S27: thuộc tính ảnh (MediaUrl) hiện thành ô chọn ảnh, không phải ô chữ', () => {
    const type = (t: (typeof BLOCK_TYPES)[number], k: string) => deriveForm(t, vi).fields.find((f) => f.key === k)?.type;
    // S101: logo của khối Đầu trang và khối OA là logo cửa hàng, không còn ô riêng trong form.
    expect(type('header', 'logoUrl')).toBeUndefined();
    expect(type('cta_oa', 'logoUrl')).toBeUndefined();
    expect(deriveForm('benefits', vi).items?.fields.find((f) => f.key === 'iconUrl')?.type).toBe('image');
  });

  it('nhóm `prop` không còn nhãn thừa không thuộc thuộc tính nào', () => {
    const used = new Set<string>();
    for (const t of BLOCK_TYPES) {
      const d = deriveForm(t, vi);
      [...d.fields, ...(d.items?.fields ?? [])].forEach((f) => used.add(f.key));
    }
    for (const k of Object.keys(flat((RAW.vi as unknown as { builder: { prop: object } }).builder.prop))) expect(used.has(k)).toBe(true);
  });
});
