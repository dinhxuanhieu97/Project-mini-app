import { lastFour, parseDay, readDossierCsv } from './dossier-csv';

describe('đọc file hồ sơ', () => {
  it('đọc ngày theo kiểu Việt Nam và ISO, từ chối ngày không có thật', () => {
    expect(parseDay('21/12/2026')).toBe('2026-12-21');
    expect(parseDay('1/2/2026')).toBe('2026-02-01');
    expect(parseDay('21-12-2026')).toBe('2026-12-21');
    expect(parseDay('2026-12-21')).toBe('2026-12-21');
    expect(parseDay('29/02/2028')).toBe('2028-02-29');
    for (const bad of ['31/02/2026', '12/21/2026', '21/12/26', 'hôm nay', '']) expect(parseDay(bad)).toBeNull();
  });

  it('lấy 4 số cuối từ số đầy đủ, số mất số 0 đầu hoặc chỉ 4 số', () => {
    expect(lastFour('0912 345 678')).toBe('5678');
    expect(lastFour('912345678')).toBe('5678');
    expect(lastFour('+84 912.345.678')).toBe('5678');
    expect(lastFour('5678')).toBe('5678');
    expect(lastFour('678')).toBeNull();
    expect(lastFour('09abc')).toBeNull();
  });

  it('nhận tên cột không dấu, dấu phẩy, bỏ ký tự chống công thức Excel', () => {
    const out = readDossierCsv('ma bien nhan,ten thu tuc,ngay nhan,sdt,ghi chu\nhs-1,Cấp phép,21/12/2026,0900000001,\'=Mang CCCD\n');
    expect(out.errors).toEqual([]);
    expect(out.rows).toEqual([{ line: 2, value: { code: 'HS-1', procedureName: 'Cấp phép', receivedOn: '2026-12-21', phoneLast4: '0001', note: '=Mang CCCD' } }]);
  });

  it('báo mã trùng trong file cả khi dòng đó còn lỗi khác, để sửa một lần là đủ', () => {
    const r = readDossierCsv('Mã biên nhận;Tên thủ tục;Ngày nhận;Số điện thoại\nH56.0002;A;21/12/2026;0987654321\nh56.0002;B;31/02/2026;0987654321\n');
    expect(r.errors).toEqual([
      { line: 3, column: 'Mã biên nhận', message: 'Mã này đã có ở dòng 2.' },
      { line: 3, column: 'Ngày nhận', message: 'Ngày không đúng. Ghi theo dạng 21/12/2026.' },
    ]);
  });
});
