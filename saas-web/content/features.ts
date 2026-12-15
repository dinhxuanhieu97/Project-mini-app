import type { IconName } from '../components/Icon';
import type { Block } from './pages';

type WithIcon = Block & { icon: IconName };

/** Chỉ ghi điều sản phẩm đang làm được (saas-docs/01-product.md, 02-rules.md). */
export const highlights: WithIcon[] = [
  { icon: 'bank', title: 'Tiền vào thẳng tài khoản của bạn', body: 'Khách quét VietQR đã điền sẵn số tiền và mã đơn. Kết nối SePay để đơn tự chuyển sang “đã thanh toán”. Nền tảng không giữ tiền của khách.' },
  { icon: 'calendar', title: 'Đặt lịch có giờ trống thật', body: 'Khách chỉ chọn được giờ còn chỗ, tính theo thời lượng dịch vụ, nhân viên và số khách cùng lúc.' },
  { icon: 'wallet', title: 'Bắt đầu với gói miễn phí', body: 'Cần thêm dung lượng hay chi nhánh thì mua đúng phần đó, mỗi lần dùng 12 tháng.' },
];

export const features: WithIcon[] = [
  { icon: 'palette', title: 'Trình dựng kéo thả', body: 'Sắp xếp các khối, đổi màu và logo, xem trước trên điện thoại rồi mới xuất bản.' },
  { icon: 'receipt', title: 'Bán hàng', body: 'Danh mục, sản phẩm, giỏ hàng. Máy chủ tính giá. Khách trả khi nhận hàng hoặc chuyển khoản.' },
  { icon: 'calendar', title: 'Đặt lịch hẹn', body: 'Ngày giờ mở cửa, nhân viên, đổi giờ, thêm lịch cho khách gọi điện, thư nhắc gửi cho cửa hàng.' },
  { icon: 'bell', title: 'Báo đơn và lịch mới', body: 'Trang quản trị báo ngay khi đang mở; bật thêm email để không bỏ sót.' },
  { icon: 'box', title: 'Nội dung dễ cập nhật', body: 'Banner, ưu đãi, tin tức, chi nhánh. Nhập nhiều sản phẩm một lần bằng file CSV (tối đa 500 dòng).' },
  { icon: 'users', title: 'Làm việc cùng nhân viên', body: 'Mời thành viên, phân quyền chủ, quản lý, nhân viên. Bật xác thực hai lớp khi cần.' },
];

export const steps = [
  { title: 'Tạo tài khoản', body: 'Đăng ký bằng email và xác minh địa chỉ.' },
  { title: 'Chọn mẫu theo ngành', body: 'Mẫu đã có sẵn bố cục và nội dung ví dụ.' },
  { title: 'Thay nội dung của bạn', body: 'Sản phẩm, dịch vụ, giờ mở cửa, tài khoản nhận tiền.' },
  { title: 'Xem thử và xuất bản', body: 'Kiểm trên điện thoại, hài lòng thì xuất bản.' },
];

export const industries = [
  { slug: 'spa', name: 'Spa và salon', body: 'Đặt lịch, dịch vụ, ưu đãi.' },
  { slug: 'thoi-trang', name: 'Thời trang', body: 'Danh mục sản phẩm, đặt hàng.' },
  { slug: 'fnb', name: 'Quán ăn, đồ uống', body: 'Thực đơn, đặt món.' },
  { slug: 'sieu-thi-mini', name: 'Siêu thị mini', body: 'Nhiều mặt hàng, chia danh mục.' },
];

export const prepare = [
  { title: 'Email', body: 'Dùng để đăng ký và xác minh trước khi xuất bản.' },
  { title: 'Logo và ảnh', body: 'Logo cửa hàng, ảnh sản phẩm hoặc dịch vụ.' },
  { title: 'Danh sách hàng', body: 'Tên, giá, danh mục. Nhiều món thì để trong file CSV.' },
  { title: 'Giờ và địa chỉ', body: 'Giờ mở cửa, địa chỉ chi nhánh, số điện thoại.' },
  { title: 'Tài khoản ngân hàng', body: 'Để khách chuyển khoản bằng VietQR.' },
  { title: 'Nếu muốn tự động', body: 'Tài khoản SePay để đơn tự báo đã trả; email SMTP để nhận thư.' },
];
