/**
 * S133: các trang theo mẫu builder.miniapp.vn mà Portal chưa làm. Vẫn có mặt trong menu để người dùng
 * thấy lộ trình; mở ra là banner "Đang phát triển". Làm xong trang nào thì chuyển nó thành `app/(admin)/<route>/`
 * và xóa khỏi danh mục này.
 */
export interface ComingSoonPage {
  slug: string;
  title: string;
  /** Một câu: trang này giúp chủ shop làm gì. */
  tagline: string;
  /** Những việc dự kiến làm được. */
  plans: string[];
}

export const COMING_SOON: ComingSoonPage[] = [
  {
    slug: 'customers',
    title: 'Khách hàng',
    tagline: 'Danh sách khách đã đặt đơn hoặc đặt lịch, để chăm sóc và bán lại.',
    plans: ['Xem khách theo số điện thoại, lịch sử đơn và lịch hẹn', 'Gắn nhãn, ghi chú khách', 'Xuất danh sách để gửi ưu đãi'],
  },
  {
    slug: 'loyalty',
    title: 'Thẻ thành viên',
    tagline: 'Tích điểm và phân hạng để khách quay lại mua.',
    plans: ['Tạo hạng thành viên và quyền lợi', 'Tích điểm theo giá trị đơn', 'Hiện thẻ thành viên trong Mini App'],
  },
  {
    slug: 'affiliate',
    title: 'Tiếp thị liên kết',
    tagline: 'Cho đối tác giới thiệu khách và nhận hoa hồng.',
    plans: ['Cấp mã giới thiệu cho từng đối tác', 'Theo dõi đơn phát sinh từ mã', 'Đối soát và chi trả hoa hồng'],
  },
  {
    slug: 'feedback',
    title: 'Phản ánh của khách',
    tagline: 'Nhận góp ý và khiếu nại từ khách ngay trong Mini App.',
    plans: ['Khách gửi phản ánh kèm ảnh', 'Phân công người xử lý và theo dõi trạng thái', 'Báo cho khách khi đã xử lý xong'],
  },
  {
    slug: 'warranty',
    title: 'Bảo hành điện tử',
    tagline: 'Cấp mã bảo hành cho sản phẩm để khách tra cứu.',
    plans: ['Tạo mã bảo hành theo đơn hàng', 'Khách kiểm tra thời hạn trong Mini App', 'Tiếp nhận yêu cầu bảo hành'],
  },
  {
    slug: 'survey',
    title: 'Khảo sát',
    tagline: 'Hỏi ý kiến khách sau khi dùng dịch vụ.',
    plans: ['Soạn bộ câu hỏi nhanh', 'Gửi khảo sát sau đơn hoặc lịch hẹn', 'Xem kết quả tổng hợp'],
  },
  {
    slug: 'queue',
    title: 'Lấy số thứ tự',
    tagline: 'Khách lấy số từ xa, không phải đứng chờ tại quầy.',
    plans: ['Mở hàng chờ theo chi nhánh', 'Khách lấy số và xem số đang gọi', 'Gọi số từ màn hình quản lý'],
  },
  {
    slug: 'minichat',
    title: 'MiniChat',
    tagline: 'Khung trò chuyện nổi để khách hỏi nhanh cửa hàng.',
    plans: ['Bật nút chat nổi trong Mini App', 'Nhận và trả lời tin nhắn tại Portal', 'Báo khi có tin mới'],
  },
  {
    slug: 'minigame',
    title: 'MiniGame',
    tagline: 'Trò chơi nhỏ như vòng quay may mắn để kéo khách tương tác.',
    plans: ['Chọn trò chơi và phần thưởng', 'Giới hạn lượt chơi cho mỗi khách', 'Theo dõi lượt chơi và quà đã phát'],
  },
  {
    slug: 'domain',
    title: 'Tên miền riêng',
    tagline: 'Dùng website với tên miền của chính cửa hàng.',
    plans: ['Gắn tên miền và hướng dẫn trỏ DNS', 'Tự cấp chứng chỉ SSL', 'Kiểm tra trạng thái kết nối'],
  },
];

export function findComingSoon(slug: string): ComingSoonPage | undefined {
  return COMING_SOON.find((p) => p.slug === slug);
}
