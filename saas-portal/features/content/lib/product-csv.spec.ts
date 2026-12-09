import type { ProductImportResult } from '@saas/schema';
import { importSummary, ignoredText, issueText, shownErrors } from './product-csv';

const result = (p: Partial<ProductImportResult> = {}): ProductImportResult => ({ applied: false, created: 0, updated: 0, unchanged: 0, categoriesCreated: [], ignoredColumns: [], errors: [], ...p });

describe('Nhập CSV sản phẩm: chữ hiển thị', () => {
  it('tóm tắt khi xem trước và sau khi nhập', () => {
    expect(importSummary(result({ created: 12, updated: 3, unchanged: 5, categoriesCreated: ['A', 'A > B'] }))).toBe('Sẽ thêm 12 sản phẩm, sẽ cập nhật 3 sản phẩm, 5 sản phẩm giữ nguyên. Sẽ tạo danh mục: A, A > B.');
    expect(importSummary(result({ applied: true, created: 1 }))).toBe('Thêm 1 sản phẩm.');
    expect(importSummary(result({ applied: true, updated: 2 }))).toBe('Cập nhật 2 sản phẩm.');
    expect(importSummary(result())).toBe('Không có sản phẩm nào để nhập.');
  });

  it('lỗi có số dòng và tên cột; lỗi chung không có; chỉ hiện 20 lỗi đầu', () => {
    expect(issueText({ line: 4, column: 'Giá bán', message: 'Thiếu giá bán.' })).toBe('Dòng 4 · Giá bán: Thiếu giá bán.');
    expect(issueText({ line: 4, message: 'x' })).toBe('Dòng 4: x');
    expect(issueText({ line: null, message: 'File trống.' })).toBe('File trống.');
    const many = Array.from({ length: 25 }, (_, i) => ({ line: i + 2, message: 'x' }));
    expect(shownErrors(many)).toMatchObject({ more: 5 });
    expect(shownErrors(many).shown).toHaveLength(20);
    expect(ignoredText(['Màu', 'Size'])).toBe('Bỏ qua cột không nhận ra: Màu, Size.');
    expect(ignoredText([])).toBe('');
  });
});
