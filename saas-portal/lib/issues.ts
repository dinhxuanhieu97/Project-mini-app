/** Đổi đường dẫn kỹ thuật của lỗi API (`data.price`) thành tên ô chủ shop nhìn thấy. */
export interface Issue {
  path: (string | number)[];
  message: string;
}

const LABELS: Record<string, string> = {
  email: 'Email',
  password: 'Mật khẩu',
  shopName: 'Tên cửa hàng',
  name: 'Họ tên',
  phone: 'Số điện thoại',
  note: 'Ghi chú',
  title: 'Tên',
  price: 'Giá bán',
  originalPrice: 'Giá gốc',
  imageId: 'Ảnh',
  gallery: 'Ảnh thêm',
  parentId: 'Danh mục',
  sortOrder: 'Thứ tự',
  date: 'Ngày',
  time: 'Giờ',
  staffId: 'Nhân viên',
  staff: 'Nhân viên',
  openDays: 'Ngày mở cửa',
  openTime: 'Giờ mở cửa',
  closeTime: 'Giờ đóng cửa',
  stepMinutes: 'Khoảng cách giữa các giờ hẹn',
  leadMinutes: 'Thời gian đặt trước',
  maxDaysAhead: 'Số ngày nhận đặt trước',
  capacity: 'Số khách phục vụ cùng lúc',
  reminderMinutes: 'Giờ gửi thư nhắc',
  smtpHost: 'Máy chủ gửi mail',
  smtpPort: 'Cổng máy chủ',
  smtpUser: 'Email gửi',
  smtpPassword: 'Mật khẩu email gửi',
  fromName: 'Tên người gửi',
  recipients: 'Email nhận',
  bankCode: 'Ngân hàng',
  accountNumber: 'Số tài khoản',
  accountName: 'Tên chủ tài khoản',
};

/** "Tên ô: lời báo". Không biết tên ô thì chỉ giữ lời báo, không để lộ đường dẫn kỹ thuật. */
export function issueText(issue: Issue, extra: Record<string, string> = {}): string {
  const names = { ...LABELS, ...extra };
  const keys = issue.path.filter((p): p is string => typeof p === 'string' && p !== 'data' && p !== 'customer');
  const index = issue.path.find((p): p is number => typeof p === 'number');
  const key = index === undefined ? keys[keys.length - 1] : keys[0];
  const label = key === undefined ? undefined : names[key];
  if (!label) return issue.message;
  return `${label}${index === undefined ? '' : ` số ${index + 1}`}: ${issue.message}`;
}
