/**
 * Trang sản phẩm, giải pháp và ngành. Chỉ ghi điều sản phẩm đang làm được
 * (saas-docs/01-product.md, 02-rules.md, mẫu ở saas-api/src/templates/catalog.ts).
 */
import { moreLandings } from './pages-more';

type TemplateSlug = 'spa' | 'thoi-trang' | 'fnb' | 'sieu-thi-mini' | 'the-thao' | 'linh-kien-dien-tu' | 'gao-dong-que' | 'tiem-som-mai';

export type Shot =
  /** Ảnh trang quản trị: có bản rộng và bản hẹp cho điện thoại. */
  | { kind: 'screen'; name: 'builder' | 'bookings' | 'products'; alt: string }
  /** Ảnh Mini App mẫu, hiện trong khung điện thoại. */
  | { kind: 'phone'; name: TemplateSlug; alt: string };

export type Block = { title: string; body: string };

export type Landing = {
  path: string;
  group: 'san-pham' | 'giai-phap' | 'nganh';
  menu: string;
  /** Câu ngắn dưới tên mục trong menu thả xuống. */
  hint: string;
  title: string;
  lead: string;
  description: string;
  shot: Shot;
  /** Việc đang vướng; trang sản phẩm không có phần này. */
  problems?: Block[];
  featuresTitle: string;
  features: Block[];
  stepsTitle: string;
  steps: Block[];
  faq: { q: string; a: string }[];
  /** Mẫu trong Kho mẫu của Portal (trang ngành). */
  template?: TemplateSlug;
};

const ZALO_FAQ = {
  q: 'Khách đã dùng được trong Zalo chưa?',
  a: 'Bản chạy trong Zalo đang hoàn thiện. Hiện bạn dựng và xem thử trên web, nhận đơn và lịch thật khi bản Zalo phát hành.',
};

const base: Landing[] = [
  {
    path: '/trinh-dung',
    group: 'san-pham',
    menu: 'Trình dựng kéo thả',
    hint: 'Sắp khối, đổi màu, xem trước',
    title: 'Dựng giao diện cửa hàng bằng kéo thả',
    lead: 'Sắp xếp các khối, đổi màu và logo, nhìn bản xem trước bên cạnh rồi mới xuất bản.',
    description: 'Trình dựng kéo thả cho Mini App: thêm khối, đổi màu, xem trước, lưu nháp và xuất bản.',
    shot: { kind: 'screen', name: 'builder', alt: 'Trang Giao diện: danh sách khối bên trái và bản xem trước Mini App' },
    featuresTitle: 'Việc làm được trong trình dựng',
    features: [
      { title: 'Khối có sẵn', body: 'Đầu trang, banner, thao tác nhanh, danh mục, sản phẩm, dịch vụ, ưu đãi và nhiều khối khác.' },
      { title: 'Đổi thứ tự', body: 'Kéo thả hoặc bấm mũi tên lên xuống. Ẩn, nhân bản hay xóa từng khối.' },
      { title: 'Màu và logo', body: 'Chọn màu thương hiệu, nền trang và thanh điều hướng cho đúng cửa hàng của bạn.' },
      { title: 'Lưu nháp', body: 'Sửa bao lâu tùy ý. Khách chỉ thấy bản đã xuất bản.' },
      { title: 'Hoàn tác và lịch sử', body: 'Hoàn tác khi lỡ tay, quay lại bản đã xuất bản trước đó khi cần.' },
      { title: 'Xem thử trên điện thoại', body: 'Quét mã QR để mở bản nháp. Mã dùng được trong 30 phút.' },
    ],
    stepsTitle: 'Từ mẫu đến bản đầu tiên',
    steps: [
      { title: 'Chọn mẫu', body: 'Mẫu theo ngành có sẵn bố cục và nội dung ví dụ.' },
      { title: 'Sửa khối', body: 'Giữ khối cần dùng, sắp lại theo ý bạn.' },
      { title: 'Xem thử', body: 'Kiểm trên khung xem trước và trên điện thoại.' },
      { title: 'Xuất bản', body: 'Xác minh email một lần, rồi bấm xuất bản.' },
    ],
    faq: [
      { q: 'Sửa sau khi đã xuất bản được không?', a: 'Được. Bạn sửa trên bản nháp rồi xuất bản lại.' },
      { q: 'Đổi tên, giá, ảnh có phải xuất bản lại không?', a: 'Không. Nội dung như sản phẩm, dịch vụ, thông tin cửa hàng lưu là khách thấy ngay.' },
    ],
  },
  {
    path: '/quan-tri',
    group: 'san-pham',
    menu: 'Trang quản trị',
    hint: 'Đơn, lịch, hàng hóa một chỗ',
    title: 'Một trang quản trị cho đơn, lịch và nội dung',
    lead: 'Xử lý đơn và lịch hẹn, cập nhật hàng hóa, phân việc cho nhân viên trên máy tính hoặc điện thoại.',
    description: 'Trang quản trị cửa hàng: đơn hàng, lịch hẹn, sản phẩm, thanh toán, thông báo và thành viên.',
    shot: { kind: 'screen', name: 'bookings', alt: 'Trang Lịch hẹn trong trang quản trị với các lịch đã xác nhận' },
    featuresTitle: 'Việc hằng ngày',
    features: [
      { title: 'Đơn hàng', body: 'Lọc theo trạng thái, chuyển trạng thái, biết đơn nào đã thanh toán.' },
      { title: 'Lịch hẹn', body: 'Xem lịch, đổi giờ, thêm lịch cho khách gọi điện, đánh dấu xong hoặc khách không đến.' },
      { title: 'Nội dung', body: 'Sản phẩm, danh mục, dịch vụ, banner, ưu đãi, tin tức và chi nhánh.' },
      { title: 'Thông báo', body: 'Báo đơn và lịch mới khi đang mở trang; cài email của cửa hàng để nhận thư.' },
      { title: 'Thành viên', body: 'Mời nhân viên bằng email, chia vai trò chủ, quản lý, nhân viên.' },
      { title: 'Bảo mật', body: 'Bật xác thực hai lớp cho tài khoản khi cần.' },
    ],
    stepsTitle: 'Một ngày dùng trang quản trị',
    steps: [
      { title: 'Xem việc mới', body: 'Đơn và lịch mới hiện ở chuông thông báo.' },
      { title: 'Xác nhận', body: 'Chuyển trạng thái đơn, sắp lại giờ hẹn khi cần.' },
      { title: 'Cập nhật hàng', body: 'Sửa giá, ảnh hoặc ẩn món tạm ngừng.' },
      { title: 'Đối chiếu tiền', body: 'Trang Thanh toán cho biết tiền vừa về khi đã nối SePay.' },
    ],
    faq: [
      { q: 'Dùng trên điện thoại được không?', a: 'Được. Trang quản trị tự co theo màn hình điện thoại.' },
      { q: 'Nhân viên có sửa được tài khoản nhận tiền không?', a: 'Không. Chỉ chủ cửa hàng sửa được.' },
    ],
  },
  {
    path: '/giai-phap/ban-hang',
    group: 'giai-phap',
    menu: 'Bán hàng',
    hint: 'Giỏ hàng, nhận đơn, trả tiền',
    title: 'Nhận đơn hàng gọn, không sót',
    lead: 'Khách xem hàng, bỏ vào giỏ và đặt đơn. Cửa hàng nhận đơn có đủ món, giá, địa chỉ.',
    description: 'Bán hàng trên Mini App: danh mục, sản phẩm, giỏ hàng, COD hoặc chuyển khoản VietQR.',
    shot: { kind: 'screen', name: 'products', alt: 'Danh sách sản phẩm trong trang quản trị, có ảnh, giá và nút sửa' },
    problems: [
      { title: 'Đơn nằm rải rác trong tin nhắn', body: 'Khách hỏi giá, chốt món, gửi địa chỉ qua nhiều tin, dễ sót.' },
      { title: 'Tính tiền bằng tay', body: 'Cộng nhầm giá hoặc quên món khi đông đơn.' },
      { title: 'Khó biết ai đã chuyển tiền', body: 'Phải mở app ngân hàng dò từng giao dịch.' },
    ],
    featuresTitle: 'Cách giải quyết',
    features: [
      { title: 'Danh mục và sản phẩm', body: 'Ảnh, giá, giá cũ, biến thể như cỡ hay màu. Nhập nhiều món bằng file CSV.' },
      { title: 'Giỏ hàng', body: 'Khách tự chọn món và số lượng. Máy chủ tính lại giá trước khi nhận đơn.' },
      { title: 'Hai cách trả tiền', body: 'Trả khi nhận hàng, hoặc chuyển khoản bằng VietQR đã điền sẵn số tiền và mã đơn.' },
      { title: 'Tiền vào thẳng cửa hàng', body: 'Nền tảng không giữ và không thu hộ tiền của khách.' },
      { title: 'Tự báo đã thanh toán', body: 'Nối SePay để đơn tự chuyển sang “đã thanh toán” khi tiền về.' },
      { title: 'Báo đơn mới', body: 'Trang quản trị báo ngay; cài email của cửa hàng để nhận thư.' },
    ],
    stepsTitle: 'Một đơn đi như thế nào',
    steps: [
      { title: 'Khách chọn món', body: 'Xem danh mục, chọn biến thể và số lượng.' },
      { title: 'Điền thông tin', body: 'Tên, số điện thoại, địa chỉ nhận hàng.' },
      { title: 'Trả tiền', body: 'Chọn trả khi nhận hoặc chuyển khoản.' },
      { title: 'Cửa hàng xử lý', body: 'Đơn hiện ở trang Đơn hàng để chuyển trạng thái.' },
    ],
    faq: [
      { q: 'Có quản lý tồn kho không?', a: 'Có. Bạn bật theo dõi số lượng còn cho từng món. Đặt đơn thì tự trừ, hủy đơn thì cộng lại, hết thì khách không đặt được.' },
      { q: 'Có nối đơn vị giao hàng không?', a: 'Chưa. Cửa hàng tự giao hoặc tự gọi đơn vị vận chuyển.' },
      ZALO_FAQ,
    ],
  },
  {
    path: '/giai-phap/dat-lich',
    group: 'giai-phap',
    menu: 'Đặt lịch hẹn',
    hint: 'Khách chọn giờ còn trống',
    title: 'Khách tự đặt lịch vào giờ còn trống',
    lead: 'Giờ hiện cho khách được tính theo giờ mở cửa, thời lượng dịch vụ, nhân viên và số khách cùng lúc.',
    description: 'Đặt lịch hẹn trên Mini App: giờ trống thật, chọn nhân viên, đổi giờ và thư nhắc cho cửa hàng.',
    shot: { kind: 'screen', name: 'bookings', alt: 'Danh sách lịch hẹn với giờ, dịch vụ, giá và nhân viên' },
    problems: [
      { title: 'Trùng giờ', body: 'Ghi sổ tay, hai khách cùng được hẹn một khung giờ.' },
      { title: 'Gọi qua gọi lại', body: 'Mất công nhắn tin để tìm giờ phù hợp cho cả hai bên.' },
      { title: 'Quên lịch', body: 'Đến sát giờ mới nhớ có khách.' },
    ],
    featuresTitle: 'Cách giải quyết',
    features: [
      { title: 'Giờ trống thật', body: 'Khách chỉ chọn được giờ còn chỗ.' },
      { title: 'Theo nhân viên', body: 'Khai nhân viên để khách chọn người, hoặc đặt số khách cùng lúc.' },
      { title: 'Quy tắc của bạn', body: 'Ngày mở cửa, giờ đóng mở, bước giờ, đặt trước bao lâu.' },
      { title: 'Thêm lịch hộ khách', body: 'Khách gọi điện hay ghé trực tiếp thì cửa hàng tự thêm.' },
      { title: 'Đổi giờ và trạng thái', body: 'Đổi giờ, hủy, đánh dấu hoàn thành hoặc khách không đến.' },
      { title: 'Thư nhắc cửa hàng', body: 'Gửi thư cho cửa hàng trước giờ hẹn khi đã cài email.' },
    ],
    stepsTitle: 'Khách đặt lịch trong bốn bước',
    steps: [
      { title: 'Chọn dịch vụ', body: 'Kèm giá và thời lượng.' },
      { title: 'Chọn ngày', body: 'Chỉ những ngày cửa hàng nhận đặt.' },
      { title: 'Chọn giờ', body: 'Chỉ giờ còn trống.' },
      { title: 'Để lại liên hệ', body: 'Tên và số điện thoại, xong.' },
    ],
    faq: [
      { q: 'Có gửi tin nhắc cho khách không?', a: 'Chưa. Thư nhắc hiện gửi cho cửa hàng.' },
      { q: 'Tắt đặt lịch khi nghỉ được không?', a: 'Được. Bạn tắt đặt lịch hoặc bỏ ngày mở cửa trong phần cài đặt.' },
      ZALO_FAQ,
    ],
  },
  {
    path: '/nganh/spa',
    group: 'nganh',
    menu: 'Spa và salon',
    hint: 'Dịch vụ và đặt lịch',
    title: 'Mini App cho spa và salon',
    lead: 'Giới thiệu dịch vụ có ảnh và giá, nhận đặt lịch theo giờ, đăng ưu đãi cho khách quen.',
    description: 'Mini App cho spa, salon: danh sách dịch vụ, đặt lịch theo giờ trống và ưu đãi.',
    shot: { kind: 'phone', name: 'spa', alt: 'Mẫu Mini App spa Mộc Hương: banner, nút chăm sóc da, massage, đặt lịch và dịch vụ' },
    template: 'spa',
    featuresTitle: 'Phần spa cần dùng',
    features: [
      { title: 'Danh sách dịch vụ', body: 'Ảnh, giá, giá ưu đãi và thời lượng từng dịch vụ.' },
      { title: 'Đặt lịch theo giờ', body: 'Khách chọn giờ còn trống, chọn được nhân viên.' },
      { title: 'Ưu đãi', body: 'Đăng chương trình giảm giá ngay trên trang chủ.' },
      { title: 'Chi nhánh', body: 'Địa chỉ, số điện thoại bấm gọi được và giờ mở cửa.' },
    ],
    stepsTitle: 'Mở cửa hàng spa',
    steps: [
      { title: 'Dùng mẫu', body: 'Bắt đầu từ mẫu Mộc Hương Spa.' },
      { title: 'Nhập dịch vụ', body: 'Thay tên, giá, ảnh của bạn.' },
      { title: 'Cài đặt lịch', body: 'Giờ mở cửa, nhân viên, số khách cùng lúc.' },
      { title: 'Xem thử', body: 'Đặt thử một lịch trước khi đưa cho khách.' },
    ],
    faq: [
      { q: 'Khách có chọn được thợ quen không?', a: 'Được, khi bạn khai danh sách nhân viên trong cài đặt đặt lịch.' },
      { q: 'Có thẻ thành viên và tích điểm không?', a: 'Chưa có.' },
      ZALO_FAQ,
    ],
  },
  {
    path: '/nganh/thoi-trang',
    group: 'nganh',
    menu: 'Thời trang',
    hint: 'Cỡ, màu, bộ sưu tập',
    title: 'Mini App cho cửa hàng thời trang',
    lead: 'Trưng bày sản phẩm theo danh mục, có cỡ và màu, nhận đơn giao tận nơi.',
    description: 'Mini App cho shop thời trang: danh mục, biến thể cỡ màu, giỏ hàng và chuyển khoản.',
    shot: { kind: 'phone', name: 'thoi-trang', alt: 'Mẫu Mini App thời trang Nắng Boutique: banner, danh mục và sản phẩm' },
    template: 'thoi-trang',
    featuresTitle: 'Phần shop thời trang cần dùng',
    features: [
      { title: 'Danh mục hai cấp', body: 'Chia váy, áo, quần, phụ kiện để khách tìm nhanh.' },
      { title: 'Cỡ và màu', body: 'Mỗi sản phẩm có tối đa 20 biến thể.' },
      { title: 'Nhiều ảnh', body: 'Ảnh chính và thêm tối đa 5 ảnh cho một sản phẩm.' },
      { title: 'Giá cũ, giá mới', body: 'Hiện phần trăm giảm để khách thấy ưu đãi.' },
    ],
    stepsTitle: 'Mở shop thời trang',
    steps: [
      { title: 'Dùng mẫu', body: 'Bắt đầu từ mẫu Nắng Boutique.' },
      { title: 'Nhập hàng', body: 'Thêm từng món hoặc nhập file CSV.' },
      { title: 'Cài nhận tiền', body: 'Điền tài khoản ngân hàng để có mã VietQR.' },
      { title: 'Xem thử', body: 'Đặt thử một đơn trước khi đưa cho khách.' },
    ],
    faq: [
      { q: 'Hết cỡ thì làm sao?', a: 'Bật theo dõi số lượng còn và nhập số cho từng cỡ, màu. Cỡ đã hết thì khách thấy “Hết hàng” và không thêm vào giỏ được.' },
      { q: 'Có đổi trả trong ứng dụng không?', a: 'Chưa có. Cửa hàng xử lý đổi trả trực tiếp với khách.' },
      ZALO_FAQ,
    ],
  },
  {
    path: '/nganh/fnb',
    group: 'nganh',
    menu: 'Quán ăn, đồ uống',
    hint: 'Thực đơn và đặt món',
    title: 'Mini App cho quán ăn và đồ uống',
    lead: 'Thực đơn có ảnh, khách tự chọn món và đặt đơn, quán được báo ngay.',
    description: 'Mini App cho quán ăn: thực đơn có ảnh, giỏ hàng, đặt đơn và báo đơn mới.',
    shot: { kind: 'phone', name: 'fnb', alt: 'Mẫu Mini App quán ăn Bếp Góc Phố: banner, danh mục món và sản phẩm bán chạy' },
    template: 'fnb',
    featuresTitle: 'Phần quán ăn cần dùng',
    features: [
      { title: 'Thực đơn theo nhóm', body: 'Cơm, bún phở, đồ uống, ăn vặt.' },
      { title: 'Giỏ hàng', body: 'Khách chọn nhiều món trong một đơn.' },
      { title: 'Combo và ưu đãi', body: 'Đăng banner, ưu đãi theo ngày.' },
      { title: 'Báo đơn mới', body: 'Trang quản trị báo ngay khi có đơn.' },
    ],
    stepsTitle: 'Mở quán trên Mini App',
    steps: [
      { title: 'Dùng mẫu', body: 'Bắt đầu từ mẫu Bếp Góc Phố.' },
      { title: 'Nhập thực đơn', body: 'Tên món, giá, ảnh.' },
      { title: 'Bật nhận đơn', body: 'Cài tài khoản nhận tiền và email báo đơn.' },
      { title: 'Xem thử', body: 'Đặt thử một đơn từ điện thoại.' },
    ],
    faq: [
      { q: 'Có gọi món tại bàn bằng mã QR từng bàn không?', a: 'Chưa có.' },
      { q: 'Có nối ứng dụng giao đồ ăn không?', a: 'Chưa có. Quán tự giao hoặc tự gọi người giao.' },
      ZALO_FAQ,
    ],
  },
  {
    path: '/nganh/sieu-thi-mini',
    group: 'nganh',
    menu: 'Siêu thị mini',
    hint: 'Nhiều mặt hàng, giao tận nhà',
    title: 'Mini App cho siêu thị mini',
    lead: 'Nhiều mặt hàng chia theo danh mục, khách đặt giao tận nhà, trả khi nhận hoặc chuyển khoản.',
    description: 'Mini App cho siêu thị mini: danh mục hàng thiết yếu, nhập CSV, giỏ hàng và đặt giao.',
    shot: { kind: 'phone', name: 'sieu-thi-mini', alt: 'Mẫu Mini App siêu thị Chợ Xanh Mini: banner, danh mục và sản phẩm' },
    template: 'sieu-thi-mini',
    featuresTitle: 'Phần siêu thị mini cần dùng',
    features: [
      { title: 'Nhập hàng loạt', body: 'Nhập file CSV tối đa 500 dòng mỗi lần.' },
      { title: 'Danh mục hai cấp', body: 'Rau củ, thịt cá, đồ khô, sữa.' },
      { title: 'Ưu đãi trên trang chủ', body: 'Banner và khối ưu đãi thay theo tuần.' },
      { title: 'Đặt giao', body: 'Đơn có đủ địa chỉ và số điện thoại.' },
    ],
    stepsTitle: 'Mở cửa hàng',
    steps: [
      { title: 'Dùng mẫu', body: 'Bắt đầu từ mẫu Chợ Xanh Mini.' },
      { title: 'Nhập file hàng', body: 'Chuẩn bị file CSV tên, giá, danh mục.' },
      { title: 'Thêm ảnh', body: 'Ảnh cho các món bán chạy trước.' },
      { title: 'Xem thử', body: 'Đặt thử một đơn trước khi đưa cho khách.' },
    ],
    faq: [
      { q: 'Có quét mã vạch và trừ tồn kho không?', a: 'Chưa quét được mã vạch. Tồn kho thì có: bật theo dõi số lượng cho từng món, đơn đặt sẽ tự trừ.' },
      { q: 'Gói miễn phí chứa được bao nhiêu sản phẩm?', a: 'Tối đa 500 sản phẩm.' },
      ZALO_FAQ,
    ],
  },
];

/** Trang thêm đứng sau trang gốc cùng nhóm. */
export const landings: Landing[] = [...base, ...moreLandings];

export const byPath = (path: string) => {
  const page = landings.find((l) => l.path === path);
  if (!page) throw new Error(`Không có trang ${path}`);
  return page;
};
export const inGroup = (group: Landing['group']) => landings.filter((l) => l.group === group);
