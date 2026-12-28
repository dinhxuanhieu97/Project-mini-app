import { monthDays, order, presets, shiftDay, shiftMonth } from './calendar';

it('lưới tháng bắt đầu thứ Hai, luôn 6 hàng', () => {
  const days = monthDays('2026-12');
  expect(days).toHaveLength(42);
  expect([days[0], days[1], days[41]]).toEqual(['2026-11-30', '2026-12-01', '2027-01-10']);
  // Tháng bắt đầu đúng thứ Hai và tháng bắt đầu Chủ nhật.
  expect(monthDays('2027-02')[0]).toBe('2027-02-01');
  expect(monthDays('2026-11')[0]).toBe('2026-10-26');
});
it('cộng trừ ngày, tháng qua năm và năm nhuận', () => {
  expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
});
it('bấm ngày sau trước ngày đầu thì tự đảo', () => {
  expect(order('2026-12-20', '2026-12-05')).toEqual({ from: '2026-12-05', to: '2026-12-20' });
  expect(order('2026-12-05', '2026-12-05')).toEqual({ from: '2026-12-05', to: '2026-12-05' });
});
it('mốc nhanh tính cả hôm nay', () => {
  expect(presets('2026-12-27')).toEqual({
    today: { from: '2026-12-27', to: '2026-12-27' },
    week: { from: '2026-12-21', to: '2026-12-27' },
    month: { from: '2026-11-28', to: '2026-12-27' },
    thisMonth: { from: '2026-12-01', to: '2026-12-27' },
  });
});
