export const FAQ_GROUPS = ['Bắt đầu', 'Chi phí', 'Đơn, lịch và tiền', 'Vận hành và bảo mật'] as const;
export type FaqItem = { q: string; a: string; group: (typeof FAQ_GROUPS)[number] };

/** Bốn câu đầu hiện ở trang chủ. */
export const faq: FaqItem[] = [
  { group: 'Bắt đầu', q: 'Tôi không biết lập trình thì có làm được không?', a: 'Được. Bạn chọn mẫu, thay nội dung và kéo thả các khối trên trang quản trị.' },
  { group: 'Bắt đầu', q: 'Mini App đã chạy trong Zalo chưa?', a: 'Bản chạy trong Zalo đang hoàn thiện. Hiện bạn dựng và xem thử cửa hàng trên web, nhận đơn thật khi bản Zalo phát hành.' },
  { group: 'Bắt đầu', q: 'Tôi có cần đăng ký Mini App riêng với Zalo không?', a: 'Không. Các cửa hàng dùng chung một Mini App của nền tảng, dữ liệu của mỗi cửa hàng được tách riêng.' },
  { group: 'Chi phí', q: 'Chi phí thế nào?', a: 'Bạn có thể bắt đầu miễn phí. Tiện ích thêm dung lượng hoặc chi nhánh có hạn 12 tháng. Trong giai đoạn thử nghiệm, nền tảng chưa nhận nạp Credit bằng tiền thật.' },
  { group: 'Bắt đầu', q: 'Ngành nào không được nhận?', a: 'Ngành bị cấm theo danh mục của Zalo thì không nhận. Ngành bị hạn chế cần được duyệt trước.' },
  { group: 'Bắt đầu', q: 'Tôi chọn nhầm mẫu thì sao?', a: 'Mở trang Giao diện và bấm Đổi mẫu. Màu và bố cục đổi theo mẫu mới, sản phẩm, đơn và khách giữ nguyên.' },
  { group: 'Bắt đầu', q: 'Tôi có nhiều sản phẩm, có phải nhập từng cái?', a: 'Không. Bạn điền danh sách trong Excel, lưu thành file CSV rồi nhập một lần, tối đa 500 dòng.' },
  { group: 'Chi phí', q: 'Credit là gì?', a: 'Là đơn vị trả tiền trong nền tảng, 1 Credit = 1.000đ. Trong giai đoạn thử nghiệm, nền tảng chưa nhận nạp Credit bằng tiền thật.' },
  { group: 'Chi phí', q: 'Nạp Credit có hóa đơn không?', a: 'Nền tảng sẽ công bố chính sách hoàn tiền, hóa đơn và thuế cho Credit trước khi nhận tiền thật.' },
  { group: 'Đơn, lịch và tiền', q: 'Tiền khách chuyển khoản đi đâu?', a: 'Vào thẳng tài khoản ngân hàng của cửa hàng. Nền tảng không giữ và không thu hộ.' },
  { group: 'Đơn, lịch và tiền', q: 'Muốn đơn tự báo đã thanh toán thì cần gì?', a: 'Một tài khoản SePay liên kết với tài khoản ngân hàng của bạn, rồi dán địa chỉ và khóa webhook theo hướng dẫn ở trang Thanh toán.' },
  { group: 'Đơn, lịch và tiền', q: 'Khách gọi điện đặt lịch thì ghi vào đâu?', a: 'Bấm Thêm lịch ở trang Lịch hẹn. Giờ đó được giữ chỗ, khách đặt trên mạng không chọn trùng được.' },
  { group: 'Đơn, lịch và tiền', q: 'Khách có nhận được thư nhắc lịch không?', a: 'Chưa. Hiện thư báo lịch mới và thư nhắc chỉ gửi cho cửa hàng.' },
  { group: 'Vận hành và bảo mật', q: 'Nhân viên của tôi dùng chung được không?', a: 'Được. Hãy liên hệ đội hỗ trợ để mua thêm tính năng Thành viên, rồi mời bằng email và chọn vai trò quản lý hoặc nhân viên. Chỉ chủ cửa hàng sửa được tài khoản nhận tiền.' },
  { group: 'Vận hành và bảo mật', q: 'Cửa hàng khác có xem được khách của tôi không?', a: 'Không. Dữ liệu đơn, lịch và khách của mỗi cửa hàng được tách riêng.' },
  { group: 'Vận hành và bảo mật', q: 'Tôi quên mật khẩu thì làm sao?', a: 'Bấm Quên mật khẩu ở trang đăng nhập và nhập email. Liên kết đặt lại dùng được trong 30 phút.' },
  { group: 'Vận hành và bảo mật', q: 'Lỡ xóa cửa hàng có lấy lại được không?', a: 'Được trong 30 ngày, ở trang Cài đặt, nếu bạn chưa chọn xóa hẳn. Đã xóa hẳn thì không lấy lại được.' },
];
