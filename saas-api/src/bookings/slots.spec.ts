import { vnInstant } from '@saas/schema';
import { findSeat, freeSlots, openDates, type Busy, type Hours } from './slots';

const hours: Hours = { openDays: [0, 1, 2, 3, 4, 5, 6], openTime: '09:00', closeTime: '12:00', stepMinutes: 30, leadMinutes: 60, maxDaysAhead: 7, capacity: 1 };
const at = (time: string, date = '2027-03-02') => vnInstant(date, time).getTime();
const busy = (from: string, to: string, staffId: string | null = null): Busy => ({ start: at(from), end: at(to), staffId });
const dayBefore = vnInstant('2027-03-01', '08:00');

describe('giờ còn chỗ', () => {
  it('ngày mở cửa tính theo lịch Việt Nam', () => {
    // 23:30 UTC ngày 28/02/2027 đã là 01/03 ở Việt Nam (thứ Hai).
    const dates = openDates({ openDays: [1], maxDaysAhead: 8 }, new Date('2027-02-28T23:30:00Z'));
    expect(dates).toEqual(['2027-03-01', '2027-03-08']);
  });

  it('dịch vụ phải xong trước giờ đóng cửa, và đặt trước đủ lâu', () => {
    expect(freeSlots(hours, '2027-03-02', 60, [], [], dayBefore)).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
    expect(freeSlots(hours, '2027-03-02', 60, [], [], vnInstant('2027-03-02', '09:10'))).toEqual(['10:30', '11:00']);
    expect(freeSlots(hours, '2027-03-20', 60, [], [], dayBefore)).toEqual([]);
  });

  it('không khai nhân viên: tính số khách cùng lúc, hai lịch nối tiếp không cộng dồn', () => {
    expect(freeSlots(hours, '2027-03-02', 60, [], [busy('10:00', '11:00')], dayBefore)).toEqual(['09:00', '11:00']);
    const two = [busy('09:00', '10:00'), busy('10:00', '11:00')];
    expect(findSeat(at('09:30'), at('10:30'), [], 2, two)).not.toBeNull();
    expect(findSeat(at('09:30'), at('10:30'), [], 1, two)).toBeNull();
  });

  it('có nhân viên: mỗi người một khách, lịch chưa gán vẫn chiếm một người', () => {
    const staff = ['a', 'b'];
    const list = [busy('10:00', '11:00', 'a')];
    expect(findSeat(at('10:00'), at('11:00'), staff, 9, list)).toEqual({ staffId: 'b' });
    expect(findSeat(at('10:00'), at('11:00'), staff, 9, list, 'a')).toBeNull();
    expect(findSeat(at('10:00'), at('11:00'), staff, 9, [...list, busy('10:30', '11:30')])).toBeNull();
    expect(findSeat(at('11:00'), at('12:00'), staff, 9, list, 'a')).toEqual({ staffId: 'a' });
    expect(findSeat(at('11:00'), at('12:00'), staff, 9, [], 'khong-co')).toBeNull();
  });
});
