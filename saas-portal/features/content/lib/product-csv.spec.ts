import type { ProductImportResult } from '@saas/schema';
import { translator } from '../../../lib/i18n/messages';
import { importSummary, ignoredText, issueText, shownErrors } from './product-csv';

const t = translator('vi', 'content');
const result = (p: Partial<ProductImportResult> = {}): ProductImportResult => ({ applied: false, created: 0, updated: 0, unchanged: 0, categoriesCreated: [], ignoredColumns: [], errors: [], ...p });

describe('Nhập CSV sản phẩm: chữ hiển thị', () => {
  it('tóm tắt khi xem trước và sau khi nhập', () => {
    expect(importSummary(result({ created: 12, updated: 3, unchanged: 5, categoriesCreated: ['A', 'A > B'] }), t)).toBe('Sẽ thêm 12 sản phẩm, sẽ cập nhật 3 sản phẩm, 5 sản phẩm giữ nguyên. Sẽ tạo danh mục: A, A > B.');
    expect(importSummary(result({ applied: true, created: 1 }), t)).toBe('Thêm 1 sản phẩm.');
    expect(importSummary(result({ applied: true, updated: 2 }), t)).toBe('Cập nhật 2 sản phẩm.');
    expect(importSummary(result(), t)).toBe('Không có sản phẩm nào để nhập.');
  });

  it('lỗi có số dòng và tên cột; lỗi chung không có; chỉ hiện 20 lỗi đầu', () => {
    expect(issueText({ line: 4, column: 'Giá bán', message: 'Thiếu giá bán.' }, t)).toBe('Dòng 4 · Giá bán: Thiếu giá bán.');
    expect(issueText({ line: 4, message: 'x' }, t)).toBe('Dòng 4: x');
    expect(issueText({ line: null, message: 'File trống.' }, t)).toBe('File trống.');
    const many = Array.from({ length: 25 }, (_, i) => ({ line: i + 2, message: 'x' }));
    expect(shownErrors(many, t)).toMatchObject({ more: 5 });
    expect(shownErrors(many, t).shown).toHaveLength(20);
    expect(ignoredText(['Màu', 'Size'], t)).toBe('Bỏ qua cột không nhận ra: Màu, Size.');
    expect(ignoredText([], t)).toBe('');
  });

  it('tiếng Anh và tiếng Trung dùng dấu câu của tiếng đó', () => {
    const r = result({ created: 1, updated: 3, categoriesCreated: ['A'] });
    expect(importSummary(r, translator('en', 'content'))).toBe('Will add 1 product, will update 3 products. Will create categories: A.');
    expect(importSummary(r, translator('zh-CN', 'content'))).toBe('将添加 1 个商品，将更新 3 个商品。 将创建分类：A。');
  });
});
