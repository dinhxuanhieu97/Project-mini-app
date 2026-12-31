/**
 * Bài hướng dẫn cho chủ cửa hàng. Tên nút và tên trang phải đúng chữ trên trang quản trị
 * (saas-docs/06-ui-web.md, 02-rules.md). Chữ trong **hai dấu sao** là tên nút, tên mục.
 */
import type { IconName } from '../components/Icon';
import type { Shot } from './pages';

export type GuidePart = { heading: string; text?: string; steps?: string[]; points?: string[] };

export type Guide = {
  slug: string;
  group: GuideGroup;
  icon: IconName;
  title: string;
  lead: string;
  parts: GuidePart[];
  note?: string;
  shot?: Shot;
};

export const GUIDE_GROUPS = ['Bắt đầu', 'Giao diện và hàng hóa', 'Đơn, lịch và tiền', 'Vận hành'] as const;
export type GuideGroup = (typeof GUIDE_GROUPS)[number];

export const guides: Guide[] = [
  {
    slug: 'tao-cua-hang',
    group: 'Bắt đầu',
    icon: 'store',
    title: 'Tạo cửa hàng từ mẫu',
    lead: 'Đăng ký, chọn mẫu theo ngành và có ngay một cửa hàng để sửa.',
    parts: [
      {
        heading: 'Tạo tài khoản và chọn mẫu',
        steps: [
          'Mở **Kho mẫu**, chọn ngành gần với cửa hàng của bạn nhất.',
          'Bấm **Xem trước** để xem mẫu trên khung điện thoại, ưng thì bấm **Dùng mẫu**.',
          'Nhập tên, email, mật khẩu (từ 10 ký tự) và tên cửa hàng.',
          'Mở thư xác minh trong hộp thư và bấm liên kết. Không thấy thì xem mục thư rác.',
        ],
      },
      {
        heading: 'Làm gì sau khi tạo xong',
        text: 'Trang **Tổng quan** có sẵn các bước bắt đầu. Bạn làm lần lượt từ trên xuống, mỗi bước có nút mở đúng trang cần làm.',
        points: ['Thay sản phẩm, dịch vụ ví dụ bằng hàng của bạn.', 'Cài giờ mở cửa nếu nhận đặt lịch.', 'Thêm tài khoản ngân hàng nếu muốn khách chuyển khoản.', 'Xem thử rồi xuất bản.'],
      },
    ],
    note: 'Một tài khoản làm chủ được tối đa 10 cửa hàng. Cửa hàng tạo từ mẫu chỉ hiện với khách sau khi bạn xuất bản.',
  },
  {
    slug: 'xuat-ban',
    group: 'Bắt đầu',
    icon: 'phone',
    title: 'Xem thử và xuất bản',
    lead: 'Kiểm tra trên điện thoại của bạn trước khi khách nhìn thấy.',
    parts: [
      {
        heading: 'Xem thử',
        steps: ['Mở trang **Tổng quan**, xem khung điện thoại ở phần xem trước.', 'Chuyển giữa **Khách thấy** và **Bản nháp** để so hai bản.', 'Quét mã QR bằng điện thoại để mở bản nháp. Mã dùng được trong 30 phút.'],
      },
      {
        heading: 'Xuất bản',
        steps: ['Mở trang **Giao diện**, bấm **Xuất bản**.', 'Đọc danh sách thay đổi so với bản khách đang thấy.', 'Bấm **Xuất bản ngay**.'],
      },
      {
        heading: 'Muốn quay về bản cũ',
        text: 'Mở mục **Lịch sử** ở trang Giao diện và chọn bản đã xuất bản trước đó. Hàng hóa và đơn không bị ảnh hưởng.',
      },
    ],
    note: 'Cần xác minh email trước lần xuất bản đầu tiên.',
  },
  {
    slug: 'chinh-giao-dien',
    group: 'Giao diện và hàng hóa',
    icon: 'palette',
    title: 'Chỉnh giao diện trang chủ',
    lead: 'Sắp xếp các khối, đổi màu và thanh menu, nhìn kết quả ngay bên cạnh.',
    shot: { kind: 'screen', name: 'builder', alt: 'Trang Giao diện: danh sách khối và bản xem trước Mini App' },
    parts: [
      {
        heading: 'Sửa các khối',
        steps: ['Mở trang **Giao diện**, mục **Khối trang chủ**.', 'Bấm vào một khối để sửa chữ, ảnh và kiểu hiển thị.', 'Dùng mũi tên lên xuống hoặc kéo để đổi thứ tự. Có thể ẩn, nhân bản hay xóa từng khối.', 'Bấm **Thêm khối** khi cần khối mới.'],
      },
      { heading: 'Đổi màu và thanh menu', text: 'Mục **Màu sắc** chỉnh màu thương hiệu và nền. Mục **Thanh menu** chọn kiểu, màu và từ 2 đến 5 mục cho thanh dưới của Mini App.' },
      { heading: 'Lỡ tay thì sao', text: 'Bấm **Hoàn tác** để lùi từng bước. Khách chỉ thấy giao diện mới sau khi bạn xuất bản.' },
    ],
  },
  {
    slug: 'doi-mau',
    group: 'Giao diện và hàng hóa',
    icon: 'swap',
    title: 'Đổi sang mẫu khác',
    lead: 'Đổi màu và bố cục theo mẫu mới, hàng hóa và đơn giữ nguyên.',
    parts: [
      {
        heading: 'Cách đổi',
        steps: ['Mở trang **Giao diện**, bấm **Đổi mẫu**.', 'Chọn một mẫu để xem thử với chính hàng của bạn.', 'Chuyển giữa **Mẫu mới** và **Đang dùng** để so sánh.', 'Ưng thì bấm **Dùng giao diện này**, rồi xuất bản.'],
      },
      {
        heading: 'Cái gì đổi, cái gì giữ',
        points: ['Đổi: màu sắc, nền, thứ tự và kiểu các khối, kiểu thanh menu.', 'Giữ: sản phẩm, dịch vụ, đơn, lịch hẹn, khách, ảnh, banner và chữ bạn đã viết.'],
      },
    ],
    note: 'Trước khi xuất bản, bạn bấm **Quay lại giao diện cũ** lúc nào cũng được.',
  },
  {
    slug: 'them-san-pham',
    group: 'Giao diện và hàng hóa',
    icon: 'box',
    title: 'Thêm sản phẩm và dịch vụ',
    lead: 'Thêm từng món, hoặc đưa cả danh sách từ Excel lên một lần.',
    shot: { kind: 'screen', name: 'products', alt: 'Trang Sản phẩm trong trang quản trị' },
    parts: [
      {
        heading: 'Thêm từng món',
        steps: ['Mở **Danh mục** và tạo nhóm hàng trước, ví dụ “Áo”, “Váy”.', 'Mở **Sản phẩm**, thêm tên, giá, ảnh và chọn danh mục.', 'Món có nhiều cỡ hoặc màu thì bấm **Thêm biến thể**, tối đa 20 loại mỗi món.'],
      },
      {
        heading: 'Đưa danh sách từ Excel',
        steps: ['Ở trang Sản phẩm bấm **Nhập CSV**, rồi **Tải file mẫu**.', 'Điền danh sách trong Excel hoặc Google Sheets và lưu thành file CSV. Bắt buộc có cột “Tên sản phẩm” và “Giá bán”.', 'Bấm **Chọn file CSV**, xem lại kết quả kiểm tra.', 'Không còn lỗi thì bấm **Nhập vào cửa hàng**.'],
      },
      { heading: 'Dịch vụ đặt lịch', text: 'Thêm ở trang **Dịch vụ**, nhớ ghi thời lượng. Giờ trống khách thấy được tính theo thời lượng này.' },
    ],
    note: 'Sản phẩm, dịch vụ lưu xong là khách thấy ngay, không cần xuất bản. Mỗi lần nhập tối đa 500 dòng; ảnh thêm riêng ở từng sản phẩm.',
  },
  {
    slug: 'xu-ly-don',
    group: 'Đơn, lịch và tiền',
    icon: 'receipt',
    title: 'Xử lý đơn hàng',
    lead: 'Từ lúc đơn vào tới khi giao xong.',
    parts: [
      {
        heading: 'Các bước của một đơn',
        steps: ['Đơn mới nằm ở mục **Chờ xác nhận** của trang **Đơn hàng**.', 'Gọi hoặc nhắn khách nếu cần, rồi bấm **Xác nhận đơn**.', 'Gửi hàng thì bấm **Bắt đầu giao**.', 'Khách nhận hàng thì bấm **Hoàn thành**.'],
      },
      {
        heading: 'Nhãn tiền trên đơn',
        points: ['**Trả khi nhận**: khách trả tiền lúc nhận hàng.', 'Đơn chuyển khoản hiện rõ đã trả hay chưa. Khách trả thiếu thì có kèm số tiền đã nhận.'],
      },
    ],
    note: 'Đã hủy thì không khôi phục được đơn. Đơn đã nhận tiền mà hủy thì bạn tự hoàn lại cho khách.',
  },
  {
    slug: 'nhan-dat-lich',
    group: 'Đơn, lịch và tiền',
    icon: 'calendar',
    title: 'Nhận đặt lịch hẹn',
    lead: 'Cài giờ mở cửa và nhân viên để khách chỉ chọn được giờ còn trống.',
    shot: { kind: 'screen', name: 'bookings', alt: 'Trang Lịch hẹn trong trang quản trị' },
    parts: [
      {
        heading: 'Bật nhận lịch',
        steps: ['Mở trang **Lịch hẹn**, chọn **Cài đặt đặt lịch**.', 'Chọn ngày mở cửa, giờ mở và giờ đóng.', 'Thêm nhân viên. Không có nhân viên riêng thì nhập số khách phục vụ cùng lúc.', 'Bấm **Lưu cài đặt đặt lịch**.'],
      },
      {
        heading: 'Khách gọi điện đặt',
        text: 'Bấm **Thêm lịch**, chọn dịch vụ, ngày, giờ và nhập tên khách. Lịch này được xác nhận luôn, số điện thoại không bắt buộc.',
      },
      {
        heading: 'Đổi giờ và kết thúc lịch',
        points: ['Đổi được giờ của lịch mới hoặc đã xác nhận.', 'Sau giờ hẹn, đánh dấu lịch **Hoàn thành** hoặc **Khách không đến**.'],
      },
    ],
    note: 'Đổi giờ xong, bạn cần tự báo cho khách. Hệ thống hiện chỉ gửi thư nhắc cho cửa hàng.',
  },
  {
    slug: 'nhan-chuyen-khoan',
    group: 'Đơn, lịch và tiền',
    icon: 'bank',
    title: 'Nhận tiền chuyển khoản',
    lead: 'Khách quét mã VietQR, tiền vào thẳng tài khoản ngân hàng của bạn.',
    parts: [
      {
        heading: 'Thêm tài khoản nhận tiền',
        steps: ['Chủ cửa hàng mở trang **Thanh toán**.', 'Nhập ngân hàng, số tài khoản và tên chủ tài khoản.', 'Nhập mật khẩu đăng nhập để xác nhận, rồi bấm **Lưu tài khoản**.'],
      },
      {
        heading: 'Để đơn tự báo đã trả tiền',
        text: 'Phần này không bắt buộc. Bạn cần một tài khoản SePay, là dịch vụ báo khi tài khoản ngân hàng có tiền vào.',
        steps: ['Liên kết tài khoản ngân hàng của bạn với SePay.', 'Ở trang Thanh toán, bấm **Tạo khóa webhook mới** và chép khóa ngay, vì khóa chỉ hiện một lần.', 'Dán địa chỉ và khóa vào SePay theo hướng dẫn trên trang.'],
      },
    ],
    note: 'Nền tảng không giữ tiền và không thu hộ. Chưa thêm tài khoản thì khách chỉ chọn được trả tiền khi nhận hàng.',
  },
  {
    slug: 'nhan-thong-bao',
    group: 'Vận hành',
    icon: 'bell',
    title: 'Nhận báo đơn và lịch mới',
    lead: 'Báo trên trình duyệt khi đang mở, và qua email khi bạn đi vắng.',
    parts: [
      { heading: 'Trên máy đang mở trang quản trị', steps: ['Mở trang **Thông báo**.', 'Bấm **Bật thông báo trình duyệt** và chọn Cho phép khi trình duyệt hỏi.'] },
      {
        heading: 'Qua email',
        steps: ['Chủ cửa hàng mở trang **Thông báo**, phần email.', 'Nhập email dùng để gửi và mật khẩu ứng dụng. Với Gmail, đây là mật khẩu riêng tạo trong tài khoản Google, không phải mật khẩu đăng nhập.', 'Nhập từ 1 đến 5 email nhận thư, chọn loại thư muốn nhận.', 'Bấm **Lưu cài đặt email**, rồi **Gửi thư thử** để kiểm tra.'],
      },
    ],
  },
  {
    slug: 'nhan-vien',
    group: 'Vận hành',
    icon: 'users',
    title: 'Mời nhân viên và phân quyền',
    lead: 'Tính năng Thành viên được bán riêng. Liên hệ đội hỗ trợ để mở trước khi gửi lời mời.',
    parts: [
      { heading: 'Gửi lời mời', steps: ['Mở trang **Thành viên**.', 'Nhập email người được mời và chọn vai trò.', 'Bấm **Gửi lời mời**. Người nhận mở thư trong vòng 7 ngày để tham gia.'] },
      {
        heading: 'Ba vai trò',
        points: ['**Chủ**: làm được mọi việc, gồm cài tài khoản nhận tiền.', '**Quản lý**: giao diện, hàng hóa, đơn, lịch, tiện ích. Không sửa được tài khoản nhận tiền.', '**Nhân viên**: xem hàng hóa, xử lý đơn và lịch hẹn.'],
      },
      { heading: 'Bảo vệ tài khoản', text: 'Bật **Xác thực 2 lớp** ở trang **Cài đặt** để khi đăng nhập cần thêm mã 6 số trên điện thoại. Nhớ cất 8 mã khôi phục, chúng chỉ hiện một lần.' },
    ],
  },
  {
    slug: 'credit-va-tien-ich',
    group: 'Vận hành',
    icon: 'wallet',
    title: 'Nạp Credit và mua thêm dung lượng',
    lead: 'Dùng khi gói Miễn phí không còn đủ chỗ.',
    parts: [
      { heading: 'Xem đã dùng bao nhiêu', text: 'Trang **Tài nguyên** cho biết dung lượng ảnh, số sản phẩm và chi nhánh đã dùng so với giới hạn.' },
      {
        heading: 'Nạp Credit',
        steps: ['Xác minh email nếu chưa làm.', 'Mở **Ví Credit**, phần **Nạp Credit**.', 'Quét mã QR hoặc chuyển khoản đúng nội dung ghi trên trang.', 'Bấm **Tôi đã chuyển, kiểm tra số dư**.'],
      },
      { heading: 'Mua tiện ích', text: 'Mở **Kho tiện ích**, chọn gói cần thêm. Tiện ích có hiệu lực 12 tháng từ lúc mua.' },
    ],
    note: '1 Credit = 1.000đ. Mỗi lần nạp được lập một hóa đơn, xem ở Ví Credit.',
  },
];

export const guidePath = (slug: string) => `/huong-dan/${slug}`;
