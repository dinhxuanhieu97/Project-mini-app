import { formatCsv, parseBool, parseCsv, parseMoney, readProductCsv, splitCategory } from './product-csv';

describe('CSV sản phẩm', () => {
  it('đọc dấu ; , và tab theo dòng đầu; ô có ngoặc kép chứa được dấu phân cách, xuống dòng và dấu "', () => {
    expect(parseCsv('a;b\r\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a;b\n"x;y";"dòng 1\ndòng 2 ""trích"""')).toEqual([['a', 'b'], ['x;y', 'dòng 1\ndòng 2 "trích"']]);
    expect(parseCsv('﻿a;b\n\n;\n1;2\n')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('ghi rồi đọc lại ra đúng dữ liệu, kể cả ô nguy hiểm với Excel', () => {
    const csv = formatCsv([
      { title: '=HYPERLINK("x")', category: 'Cha > Con', price: 189000, originalPrice: 229000, unit: 'Chai; 500ml', featured: true, visible: false, sortOrder: 3, description: 'Dòng 1\nDòng 2 "ok"' },
      { title: '-20% combo', category: '', price: 0, featured: false, visible: true, sortOrder: 0 },
    ]);
    expect(csv.startsWith('﻿Tên sản phẩm;')).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    const read = readProductCsv(csv);
    expect(read.errors).toEqual([]);
    expect(read.rows[0]!.cells).toMatchObject({ title: '=HYPERLINK("x")', category: 'Cha > Con', price: '189000', unit: 'Chai; 500ml', featured: 'Có', visible: 'Không', description: 'Dòng 1\nDòng 2 "ok"' });
    expect(read.rows[1]!.cells.title).toBe('-20% combo');
    expect(read.rows[1]!.line).toBe(3);
  });

  it('nhận tên cột không phân biệt dấu và hoa thường; báo cột lạ; bắt buộc có tên và giá', () => {
    const r = readProductCsv('TEN;gia  ban;Màu sắc;DANH MỤC\nA;1;đỏ;x');
    expect(r.errors).toEqual([]);
    expect(r.columns).toEqual(['title', 'price', 'category']);
    expect(r.ignored).toEqual(['Màu sắc']);
    expect(readProductCsv('Tên sản phẩm;Đơn vị\nA;b').errors).toEqual(['Thiếu cột “Giá bán”.']);
    expect(readProductCsv('').errors).toEqual(['File trống.']);
    expect(readProductCsv('Tên;Giá;Giá bán\nA;1;2').errors).toEqual(['Cột “Giá bán” xuất hiện hai lần.']);
  });

  it('giới hạn số dòng', () => {
    const many = ['Tên;Giá', ...Array.from({ length: 501 }, (_, i) => `P${i};1`)].join('\n');
    expect(readProductCsv(many).errors[0]).toContain('tối đa 500 dòng');
  });

  it('đọc tiền, đúng/sai, danh mục', () => {
    expect(['189.000', '189,000đ', '189000 VND', ' 1 200 000 '].map(parseMoney)).toEqual([189000, 189000, 189000, 1200000]);
    expect(['', 'abc', '12.5k', '-5'].map(parseMoney)).toEqual([null, null, null, null]);
    expect([parseBool('Có', false), parseBool('không', true), parseBool('', true), parseBool('X', false), parseBool('có lẽ', true)]).toEqual([true, false, true, true, undefined]);
    expect(splitCategory(' Chăm sóc da > Dưỡng ẩm ')).toEqual(['Chăm sóc da', 'Dưỡng ẩm']);
  });
});
