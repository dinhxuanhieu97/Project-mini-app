import { createFormat, viFormat, vnToday } from './format';

/** 23:30 ngày 5/12 ở Việt Nam: máy ở Bắc Kinh đã sang 6/12, máy chủ UTC vẫn 16:30. */
const LATE = '2026-12-05T16:30:07Z';

describe('định dạng (S377)', () => {
  it('máy ở múi giờ khác vẫn thấy giờ Việt Nam', () => {
    // jest.config.js đặt múi giờ Bắc Kinh; không đúng thì cả bài này vô nghĩa.
    expect(new Date(LATE).getDate()).toBe(6);
    expect(viFormat.dateTime(LATE)).toBe('23:30:07 5/12/2026');
    expect(viFormat.date(LATE)).toBe('5/12/2026');
    expect(viFormat.clock(LATE)).toBe('23:30');
    expect(viFormat.day('2026-12-06')).toBe('6/12/2026');
    expect(vnToday(LATE)).toBe('2026-12-05');
    expect(vnToday('2026-12-05T17:00:00Z')).toBe('2026-12-06');
  });

  it('tiếng Việt giữ đúng cách viết cũ', () => {
    const d = new Date(LATE);
    const timeZone = 'Asia/Ho_Chi_Minh';
    expect(viFormat.dateTime(LATE)).toBe(d.toLocaleString('vi-VN', { timeZone }));
    expect(viFormat.date(LATE)).toBe(d.toLocaleDateString('vi-VN', { timeZone }));
    expect(viFormat.dateTimeShort(LATE)).toBe(d.toLocaleString('vi-VN', { timeZone, dateStyle: 'short', timeStyle: 'short' }));
    expect(viFormat.vnd(1200000)).toBe('1.200.000đ');
  });

  it('tiếng Anh viết ngày trước tháng, tiền vẫn là đồng', () => {
    expect(createFormat('en').date(LATE)).toBe('05/12/2026');
    expect(createFormat('en').vnd(1200000)).toBe('1,200,000đ');
    expect(createFormat('zh-CN').date(LATE)).toBe('2026/12/5');
  });

  it('ngày không kèm năm và tên tháng theo cách viết từng tiếng', () => {
    expect([viFormat.dayMonth('2026-12-05', false), viFormat.dayMonth('2027-01-05', true)]).toEqual(['05/12', '05/01/2027']);
    expect(createFormat('en').dayMonth('2026-12-05', false)).toBe('05/12');
    expect(createFormat('zh-CN').dayMonth('2026-12-05', false)).toBe('12/5');
    expect([viFormat.monthShort('2026-12'), viFormat.monthTitle('2026-12')]).toEqual(['12', '12/2026']);
    expect([createFormat('en').monthShort('2026-12'), createFormat('en').monthTitle('2026-12')]).toEqual(['Dec', 'December 2026']);
    expect(createFormat('zh-CN').monthTitle('2026-12')).toBe('2026年12月');
  });
});
