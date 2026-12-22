import { formatCustomers, type CustomerExportRow } from './customer-csv';

const row = (over: Partial<CustomerExportRow> = {}): CustomerExportRow => ({
  id: 'x', name: 'Trần Lan', phone: '0901234567', tags: [], orderCount: 1, bookingCount: 2, spent: 350000,
  lastAt: '2026-12-21T18:00:00.000Z', createdAt: '2026-01-02T03:00:00.000Z', note: '', ...over,
});
const line = (over?: Partial<CustomerExportRow>) => formatCustomers([row(over)]).split('\r\n')[1];

describe('formatCustomers', () => {
  it('có BOM, tiêu đề tiếng Việt; ngày theo giờ Việt Nam; số điện thoại giữ số 0', () => {
    expect(formatCustomers([])).toMatch(/^\ufeffTên khách;Số điện thoại;/);
    expect(line()).toBe('Trần Lan;0901 234 567;;1;2;350000;22/12/2026;02/01/2026;');
  });

  it.each(['=1+1', '+84', '-x', '@SUM'])('ô bắt đầu bằng ký tự công thức %s bị chặn ở tên, nhãn và ghi chú', (bad) => {
    expect(line({ name: bad, tags: [bad], note: bad })).toBe(`'${bad};0901 234 567;'${bad};1;2;350000;22/12/2026;02/01/2026;'${bad}`);
  });

  it('khách chưa có số hoặc chưa có lần nào thì để trống ô', () => {
    expect(line({ phone: null, lastAt: null })).toBe('Trần Lan;;;1;2;350000;;02/01/2026;');
  });
});
