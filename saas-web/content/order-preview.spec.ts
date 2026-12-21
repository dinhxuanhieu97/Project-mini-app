import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { previewDishes, previewPrice } from './order-preview';

const catalog = readFileSync(join(__dirname, '../../saas-api/src/templates/catalog.ts'), 'utf8');

describe('món minh họa trên trang chủ', () => {
  it('tên và giá khớp mẫu Bếp Góc Phố trong Kho mẫu', () => {
    for (const dish of previewDishes) {
      expect(catalog).toContain(`title: '${dish.name}', price: ${dish.price},`);
    }
  });

  it('món nào cũng có ảnh', () => {
    for (const dish of previewDishes) {
      expect(existsSync(join(__dirname, '../public', dish.image))).toBe(true);
    }
  });

  it('giá viết theo kiểu Việt Nam', () => {
    expect(previewPrice(55000)).toBe('55.000 đ');
  });
});
