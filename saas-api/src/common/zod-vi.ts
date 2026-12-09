/**
 * Lỗi kiểm tra dữ liệu bằng tiếng Việt dễ hiểu. Thông báo khai riêng trong schema vẫn được ưu tiên;
 * trường hợp không liệt kê ở đây dùng bản dịch sẵn của Zod.
 */
import { z } from 'zod';

const n = (v: number | bigint) => v.toLocaleString('vi-VN');
const unit = (origin: string) => (origin === 'string' ? ' ký tự' : origin === 'array' || origin === 'set' ? ' mục' : '');

z.config(z.locales.vi());
z.config({
  customError: (issue) => {
    switch (issue.code) {
      case 'invalid_type':
        if (issue.input === undefined || issue.input === null) return 'Chưa nhập';
        return issue.expected === 'number' || issue.expected === 'int' ? 'Phải là số' : 'Giá trị không đúng loại';
      case 'too_small':
        if (issue.origin === 'string' && Number(issue.minimum) <= 1) return 'Chưa nhập';
        return `Tối thiểu ${n(issue.minimum)}${unit(issue.origin)}`;
      case 'too_big':
        return `Tối đa ${n(issue.maximum)}${unit(issue.origin)}`;
      case 'invalid_format':
        return 'Sai định dạng';
      case 'invalid_value':
        return 'Giá trị không hợp lệ';
      case 'unrecognized_keys':
        return 'Có trường không được nhận';
      default:
        return undefined;
    }
  },
});
