import { BookingSettingsInput } from '@saas/schema';

/** Share API constraints; show only the field that was blurred (or all on submit) in the form. */
export function bookingSettingsErrors(input: unknown): Record<string, string> {
  const result = BookingSettingsInput.safeParse(input);
  if (result.success) return {};
  const help: Record<string, string> = {
    openDays: 'Chọn ít nhất một ngày mở cửa.',
    openTime: 'Chọn đủ giờ và phút mở cửa.',
    closeTime: 'Chọn giờ đóng cửa muộn hơn giờ mở cửa.',
    stepMinutes: 'Chọn khoảng cách 15, 30 hoặc 60 phút.',
    leadMinutes: 'Chọn thời gian đặt trước từ 0 đến 7 ngày.',
    maxDaysAhead: 'Nhập số ngày nguyên từ 1 đến 60.',
    capacity: 'Nhập số khách nguyên từ 1 đến 50.',
    reminderMinutes: 'Chọn thời gian nhắc từ 0 đến 2 ngày.',
  };
  return Object.fromEntries(result.error.issues.map(issue => {
    const path = issue.path.join('.');
    return [path, path.endsWith('.name') ? 'Nhập tên nhân viên từ 1 đến 60 ký tự.' : help[path] ?? 'Kiểm tra và chọn lại giá trị hợp lệ.'];
  }));
}
