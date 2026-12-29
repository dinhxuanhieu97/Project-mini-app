import { localeSuffix, type Locale } from './i18n/locales';

export const videoPath = (locale: Locale) => `/video/tao-cua-hang${localeSuffix(locale)}`;

// scripts/quay-video.mjs cập nhật các mốc sau khi cắt và tăng tốc.
const starts = [0, 2.6, 4.8, 9.6, 14.2];

export const videoSteps = [
  { title: 'Đăng ký tài khoản', body: 'Nhập tên, email và mật khẩu.' },
  { title: 'Tạo cửa hàng', body: 'Đặt tên cho cửa hàng của bạn.' },
  { title: 'Chọn mẫu theo ngành', body: 'Xem trước rồi chọn mẫu phù hợp.' },
  { title: 'Sửa nội dung', body: 'Đổi tên sản phẩm mẫu rồi bấm Lưu.' },
  { title: 'Xuất bản', body: 'Kiểm tra lại rồi xuất bản trên web.' },
].map((step, i) => ({ ...step, start: starts[i]! }));

export function videoStepAt(seconds: number) {
  for (let i = starts.length - 1; i > 0; i--) {
    if (seconds >= starts[i]!) return i;
  }
  return 0;
}
