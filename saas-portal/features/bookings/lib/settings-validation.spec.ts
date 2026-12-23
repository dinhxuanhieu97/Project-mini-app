import { DEFAULT_BOOKING_SETTINGS } from './bookings';
import { bookingSettingsErrors } from './settings-validation';
import { translator } from '../../../lib/i18n/messages';

const t = translator('vi', 'bookings');

describe('lỗi hướng dẫn sửa cài đặt lịch', () => {
  it('không báo lỗi với dữ liệu hợp lệ', () => {
    expect(bookingSettingsErrors(DEFAULT_BOOKING_SETTINGS, t)).toEqual({});
  });
  it('hướng dẫn giới hạn ngày và sức chứa, không chấp nhận rỗng hoặc số lẻ', () => {
    expect(bookingSettingsErrors({ ...DEFAULT_BOOKING_SETTINGS, maxDaysAhead: 0, capacity: 1.5 }, t)).toMatchObject({
      maxDaysAhead: 'Nhập số ngày nguyên từ 1 đến 60.', capacity: 'Nhập số khách nguyên từ 1 đến 50.',
    });
  });
  it('chỉ rõ cách sửa ngày và giờ đóng cửa', () => {
    expect(bookingSettingsErrors({ ...DEFAULT_BOOKING_SETTINGS, openDays: [], openTime: '12:00', closeTime: '09:00' }, t)).toMatchObject({
      openDays: 'Chọn ít nhất một ngày mở cửa.', closeTime: 'Chọn giờ đóng cửa muộn hơn giờ mở cửa.',
    });
  });
  it('gắn lỗi tên nhân viên vào đúng dòng', () => {
    expect(bookingSettingsErrors({ ...DEFAULT_BOOKING_SETTINGS, staff: [{ name: ' ', active: true }] }, t)).toMatchObject({
      'staff.0.name': 'Nhập tên nhân viên từ 1 đến 60 ký tự.',
    });
  });
});
