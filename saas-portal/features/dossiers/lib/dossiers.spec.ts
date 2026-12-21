import { DOSSIER_STATUSES } from '@saas/schema';
import {
  SAMPLE_CSV, STATUS_FILTERS, STATUS_HELP, checkForm, emptyDossiers, emptyForm, formOf, importButton, importSummary, isLate, noteLabel, sameForm, toInput, todayVN,
} from './dossiers';

const saved = {
  id: 'd1', code: 'H56-0001', procedureName: 'Đăng ký khai sinh', status: 'processing' as const, receivedOn: '2026-12-21', dueOn: '2026-12-24',
  note: null, applicantName: null, phoneLast4: '5678', updatedAt: '', createdAt: '',
};

describe('trang Hồ sơ: biểu mẫu', () => {
  it('mặc định ngày nhận là hôm nay theo giờ Việt Nam, trạng thái Đã tiếp nhận', () => {
    expect(todayVN(new Date('2026-12-21T18:30:00Z'))).toBe('2026-12-22');
    expect(emptyForm('2026-12-21')).toMatchObject({ receivedOn: '2026-12-21', status: 'received', dueOn: '' });
  });

  it('bỏ trống thì báo đúng từng ô bằng lời dễ hiểu', () => {
    expect(checkForm(emptyForm(''))).toEqual({
      code: 'Nhập mã biên nhận', procedureName: 'Nhập tên thủ tục', receivedOn: 'Chọn ngày nhận hồ sơ', phoneLast4: 'Nhập đúng 4 số cuối điện thoại',
    });
  });

  it('cần bổ sung hoặc không giải quyết thì bắt buộc lời nhắn; hẹn trả không trước ngày nhận', () => {
    const f = { ...formOf(saved), status: 'supplement' as const };
    expect(checkForm(f)).toEqual({ note: 'Ghi rõ người dân cần bổ sung giấy tờ gì' });
    expect(checkForm({ ...f, status: 'rejected' })).toEqual({ note: 'Ghi rõ lý do không giải quyết' });
    expect(checkForm({ ...f, note: 'Mang CCCD' })).toEqual({});
    expect(checkForm({ ...formOf(saved), dueOn: '2026-12-20' })).toEqual({ dueOn: 'Ngày hẹn trả không được trước ngày nhận' });
    expect(noteLabel('supplement')).toBe('Giấy tờ cần bổ sung');
    expect(noteLabel('ready')).toBe('Lời nhắn cho người dân');
  });

  it('gửi lên: ô trống thành null, so sánh bỏ khoảng trắng thừa để biết có thay đổi chưa lưu', () => {
    expect(toInput({ ...formOf(saved), dueOn: '', note: '  ' })).toMatchObject({ dueOn: null, note: null, applicantName: null });
    expect(sameForm(formOf(saved), { ...formOf(saved), procedureName: 'Đăng ký khai sinh ' })).toBe(true);
    expect(sameForm(formOf(saved), { ...formOf(saved), status: 'ready' })).toBe(false);
  });
});

describe('trang Hồ sơ: danh sách', () => {
  it('trễ hẹn chỉ khi quá ngày hẹn mà chưa có kết quả', () => {
    expect(isLate(saved, '2026-12-25')).toBe(true);
    expect(isLate(saved, '2026-12-24')).toBe(false);
    expect(isLate({ ...saved, status: 'ready' }, '2026-12-25')).toBe(false);
    expect(isLate({ ...saved, dueOn: null }, '2027-01-01')).toBe(false);
  });

  it('đủ bộ lọc và lời giải thích cho mọi trạng thái; câu khi rỗng nói cách thêm', () => {
    expect(STATUS_FILTERS.map((f) => f.value)).toEqual(['', ...DOSSIER_STATUSES]);
    for (const s of DOSSIER_STATUSES) expect(STATUS_HELP[s]).toBeTruthy();
    expect(emptyDossiers('', '')).toContain('Thêm hồ sơ');
    expect(emptyDossiers('ready', '')).toBe('Không có hồ sơ nào ở mục “Có kết quả”.');
    expect(emptyDossiers('ready', ' binh ')).toBe('Không có hồ sơ nào khớp “binh” ở mục “Có kết quả”.');
  });
});

describe('trang Hồ sơ: nhập file', () => {
  it('câu tóm tắt và nút nói rõ số hồ sơ', () => {
    const r = { applied: false, created: 2, updated: 1, unchanged: 3, ignoredColumns: [], errors: [] };
    expect(importSummary(r)).toBe('Sẽ thêm 2 hồ sơ, sẽ cập nhật 1 hồ sơ, 3 hồ sơ giữ nguyên.');
    expect(importSummary({ ...r, applied: true })).toBe('Thêm 2 hồ sơ, cập nhật 1 hồ sơ, 3 hồ sơ giữ nguyên.');
    expect(importButton(r)).toBe('Nhập 3 hồ sơ');
    expect(importSummary({ ...r, created: 0, updated: 0, unchanged: 0 })).toBe('Không có hồ sơ nào để nhập.');
  });

  it('file mẫu có BOM, đủ bốn cột bắt buộc và hai dòng ví dụ', () => {
    expect(SAMPLE_CSV.startsWith('\uFEFF')).toBe(true);
    const [head, ...rows] = SAMPLE_CSV.slice(1).trim().split('\r\n');
    expect(head!.split(';')).toEqual(expect.arrayContaining(['Mã biên nhận', 'Tên thủ tục', 'Ngày nhận', 'Số điện thoại']));
    expect(rows).toHaveLength(2);
  });
});
