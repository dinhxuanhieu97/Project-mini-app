/**
 * Mẫu cửa hàng. Tên cửa hàng, món hàng và giá đều tự đặt để minh họa. Ảnh chụp nằm ở images/<slug>/<n>.jpg,
 * theo thứ tự nội dung của mẫu; nguồn và giấy phép ghi ở credits.json cùng thư mục.
 * Không dùng ảnh, logo hay tên mẫu lấy từ nền tảng cạnh tranh.
 */
import { banLeA } from './ban-le-a';
import { banLeB } from './ban-le-b';
import { banLeC } from './ban-le-c';
import { banMai } from './giao-duc-ban-mai';
import { cauVong } from './giao-duc-cau-vong';
import { NAV_SHAPES } from './nav-shapes';
import { gocTuHoc } from './giao-duc-goc-tu-hoc';
import type { AppConfigInput, BlockProps, BuiltinIcon, ContentKind, Link, SystemPage } from '@saas/schema';

/** Đích bắt buộc khai: nhãn hứa gì thì nút mở đúng thứ đó (S159). `chat_oa` là chat với Zalo OA của shop, `post` là tên một bài trong `news` của mẫu (S440). */
type Action = [label: string, icon: BuiltinIcon, to: SystemPage | 'chat_oa' | { post: string }];
/** Id các bài viết của mẫu, theo tên bài. */
export type PostIds = ReadonlyMap<string, string>;
type HomeBlockId = 'header' | 'banner' | 'actions' | 'categories' | 'services' | 'products' | 'promotions' | 'benefits' | 'news' | 'cta' | 'partners' | 'oa' | 'featured';
type Promotion = { title: string; label: string; highlight: string; ctaLabel: string; note?: string; link?: Link };
type Item = { title: string; price: number; originalPrice?: number; category?: string; unit?: string; description?: string; durationMin?: number; featured?: boolean };

export interface TemplateDef {
  slug: string;
  name: string;
  industry: string;
  summary: string;
  color: string;
  background: string;
  tagline: string;
  search: string;
  sells: 'services' | 'products';
  categories: string[];
  items: Item[];
  actions: Action[];
  banner: string;
  /** Trang mở ra khi bấm banner. Bỏ trống thì mở trang bán hàng; khai khi chữ trên ảnh hứa thứ khác. */
  bannerPage?: SystemPage;
  promotions: Promotion[];
  headerVariant?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5';
  /** Banner tiếp theo trong cùng băng chuyền; ảnh đánh số ngay sau banner đầu. */
  moreBanners?: string[];
  bannerVariant?: '16:9' | '3:1' | '16:9-peek';
  actionVariant?: 'icon-square' | 'icon-circle' | 'icon-plain' | 'card-horizontal' | 'scroll' | 'feature';
  actionColumns?: 3 | 4 | 5;
  promotionVariant?: 'cards' | 'vouchers' | 'ticket';
  promotionTitle?: string;
  benefits?: BlockProps<'benefits'>['items'];
  benefitsVariant?: 'row' | 'grid';
  partners?: { title: string; names: string[]; variant?: 'row' | 'grid' };
  /** Thẻ Zalo OA: mời quan tâm hoặc mở chat. */
  oa?: { title: string; description?: string; buttonLabel: string; variant?: 'card' | 'follow' | 'chat' };
  /** Thanh dưới, tối đa 5 mục. Bỏ trống thì dùng bốn mục mặc định. */
  navigation?: { page: SystemPage; label: string }[];
  /** Nút chat Zalo: nổi ở góc, hoặc ở giữa thanh dưới khi `NAV_SHAPES` ghi kiểu có nút giữa và số mục chẵn (S459). */
  miniChat?: boolean;
  cta?: BlockProps<'cta'> & { variant?: 'card' | 'banner' };
  homeOrder?: readonly HomeBlockId[];
  categoryGrid?: 'grid' | 'scroll' | 'chips' | 'image-cards';
  categoryTitle?: string;
  itemTitle?: string;
  productGrid?: 'grid-2' | 'grid-3' | 'scroll' | 'list' | 'feature';
  productLimit?: number;
  /** Hàng sản phẩm thứ hai, chỉ gồm món đánh dấu `featured`. */
  featured?: { title: string; variant?: 'scroll' | 'grid-2' | 'grid-3' | 'feature' };
  newsTitle?: string;
  newsVariant?: 'list' | 'cards' | 'feature';
  news?: { title: string; tag: string; body: string; publishedAt: string }[];
}

export const TEMPLATES: readonly TemplateDef[] = [
  {
    slug: 'spa', name: 'Mộc Hương Spa', industry: 'Spa / Salon',
    summary: 'Giới thiệu dịch vụ, nhận đặt lịch theo giờ và gửi ưu đãi cho khách quen.',
    color: '#8a3b5c', background: '#faf3f6', tagline: 'Thư giãn giữa phố', search: 'Tìm dịch vụ',
    sells: 'services', categories: [],
    items: [
      { title: 'Massage cổ vai gáy', price: 320000, originalPrice: 400000 },
      { title: 'Chăm sóc da chuyên sâu', price: 380000 },
      { title: 'Gội đầu thảo dược', price: 150000 },
      { title: 'Massage đá nóng', price: 450000 },
    ],
    actions: [['Đặt lịch', 'calendar', 'services'], ['Ưu đãi', 'percent', 'promotions'], ['Giới thiệu', 'leaf', 'about'], ['Tư vấn', 'message', 'chat_oa']],
    banner: 'Giảm 20% cho lần đặt đầu',
    promotions: [{ title: 'Gói thư giãn đôi', label: 'Ưu đãi', highlight: '25%', ctaLabel: 'Xem ngay' }],
  },
  {
    slug: 'thoi-trang', name: 'Nắng Boutique', industry: 'Thời trang',
    summary: 'Trưng bày sản phẩm theo danh mục, nhận đơn giao tận nơi và chuyển khoản.',
    color: '#2f4858', background: '#f6f7f8', tagline: 'Mặc đẹp mỗi ngày', search: 'Tìm váy, áo, phụ kiện',
    sells: 'products', categories: ['Váy', 'Áo', 'Quần', 'Phụ kiện'],
    items: [
      { title: 'Váy linen dáng suông', price: 420000, originalPrice: 520000, category: 'Váy', description: 'Vải linen, dáng suông rộng rãi, tay bồng nhẹ. Mặc đi làm hay đi chơi đều hợp.' },
      { title: 'Áo sơ mi linen cổ trụ', price: 350000, category: 'Áo', description: 'Cổ trụ cài nút, vải linen màu kem. Dễ phối với quần jean hoặc quần ống rộng.' },
      { title: 'Quần ống rộng', price: 390000, category: 'Quần', description: 'Ống suông rộng, họa tiết chìm trên nền tối. Nhắn cửa hàng số đo eo để chọn cỡ.' },
      { title: 'Túi cói đan tay', price: 260000, category: 'Phụ kiện', description: 'Túi cói hình bán nguyệt, có quai đeo. Hợp đi biển và dạo phố.' },
    ],
    actions: [['Sản phẩm', 'grid', 'products'], ['Ưu đãi', 'percent', 'promotions'], ['Đơn hàng', 'clipboard', 'orders'], ['Tư vấn', 'message', 'chat_oa']],
    banner: 'Bộ sưu tập cuối năm',
    promotions: [{ title: 'Mua 2 giảm thêm', label: 'Chỉ tuần này', highlight: '10%', ctaLabel: 'Xem ngay' }],
  },
  {
    slug: 'fnb', name: 'Bếp Góc Phố', industry: 'F&B',
    summary: 'Thực đơn có ảnh, giỏ hàng gọi món và thông báo đơn mới cho quán.',
    color: '#b4451f', background: '#fff7f2', tagline: 'Nóng hổi, giao nhanh', search: 'Tìm món',
    sells: 'products', categories: ['Cơm', 'Bún phở', 'Đồ uống', 'Ăn vặt'],
    items: [
      { title: 'Cơm gà nướng mật ong', price: 55000, category: 'Cơm', description: 'Gà nướng phết mật ong, ăn cùng cơm trắng, xà lách và cà chua.' },
      { title: 'Bún bò đặc biệt', price: 60000, originalPrice: 70000, category: 'Bún phở', description: 'Tô bún bò đầy đặn, kèm rau sống và giá. Ăn cay thì ghi chú khi đặt.' },
      { title: 'Trà đào cam sả', price: 35000, category: 'Đồ uống', description: 'Trà đào pha cam và sả, uống lạnh. Muốn ít ngọt hoặc ít đá thì ghi chú khi đặt.' },
      { title: 'Nem rán giòn', price: 45000, category: 'Ăn vặt', description: 'Nem cuốn tay, rán vàng giòn, kèm rau sống và nước chấm.' },
    ],
    actions: [['Thực đơn', 'grid', 'products'], ['Ưu đãi', 'gift', 'promotions'], ['Đơn hàng', 'clipboard', 'orders'], ['Nhắn quán', 'message', 'chat_oa']],
    banner: 'Combo trưa từ 59K',
    promotions: [{ title: 'Miễn phí giao hàng', label: 'Đơn từ 150K', highlight: '0đ', ctaLabel: 'Xem ngay' }],
  },
  {
    slug: 'sieu-thi-mini', name: 'Chợ Xanh Mini', industry: 'Siêu thị',
    summary: 'Nhiều danh mục hàng thiết yếu, đặt giao trong ngày, trả khi nhận.',
    color: '#1f7a4d', background: '#f3faf6', tagline: 'Tươi mỗi sáng', search: 'Tìm rau, gạo, sữa',
    sells: 'products', categories: ['Rau củ', 'Thịt cá', 'Đồ khô', 'Sữa'],
    items: [
      { title: 'Rau cải thìa 500g', price: 18000, category: 'Rau củ', description: 'Cải thìa lá xanh, cọng dày. Hợp xào tỏi, luộc hoặc nấu canh.' },
      { title: 'Gạo thơm túi 5kg', price: 135000, originalPrice: 150000, category: 'Đồ khô', description: 'Gạo trắng hạt dài, đóng túi 5kg. Để nơi khô ráo, đậy kín sau khi mở.' },
      { title: 'Sữa tươi chai 1 lít', price: 32000, category: 'Sữa', description: 'Chai 1 lít cho cả nhà. Giữ lạnh và dùng sớm sau khi mở nắp.' },
      { title: 'Trứng gà 10 quả', price: 34000, category: 'Thịt cá', description: 'Vỉ 10 quả, xếp trong khay giấy. Hợp ốp la, luộc và làm bánh.' },
    ],
    actions: [['Sản phẩm', 'grid', 'products'], ['Ưu đãi', 'percent', 'promotions'], ['Đơn hàng', 'clipboard', 'orders'], ['Hỗ trợ', 'headset', 'chat_oa']],
    banner: 'Rau củ giảm đến 30%',
    promotions: [{ title: 'Voucher đi chợ', label: 'Thành viên mới', highlight: '20K', ctaLabel: 'Xem ngay' }],
  },
  {
    slug: 'the-thao', name: 'Sport 247', industry: 'Bán lẻ',
    summary: 'Bán đồ thể thao theo từng môn, có ưu đãi và đặt giao tận nơi.',
    color: '#2e6b1f', background: '#f1f7e8', tagline: 'Đồ tập và dụng cụ thể thao', search: 'Tìm vợt, giày, bóng',
    sells: 'products',
    categories: ['Bóng đá', 'Cầu lông', 'Pickleball', 'Tennis', 'Tập gym', 'Giày', 'Quần áo', 'Phụ kiện'],
    items: [
      { title: 'Vợt pickleball', price: 490000, originalPrice: 700000, category: 'Pickleball', description: 'Mặt vợt màu đen, cán quấn chống trơn. Nhắn cửa hàng nếu cần chọn vợt cho người mới chơi.' },
      { title: 'Vợt cầu lông', price: 590000, originalPrice: 890000, category: 'Cầu lông', description: 'Khung màu xanh, cán đen. Hỏi cửa hàng về mức căng dây trước khi đặt.' },
      { title: 'Bóng đá số 5', price: 220000, category: 'Bóng đá', description: 'Cỡ số 5, dùng cho sân 11 người. Bơm vừa hơi trước khi chơi.' },
      { title: 'Giày chạy bộ', price: 650000, category: 'Giày', description: 'Giày buộc dây, thân lưới thoáng, đế dày. Nhắn chiều dài bàn chân để chọn cỡ.' },
      { title: 'Tạ tay 5kg', price: 240000, category: 'Tập gym', description: 'Đầu tạ lục giác không lăn khi đặt xuống sàn, tay cầm kim loại chắc tay.' },
      { title: 'Áo thun tập', price: 180000, category: 'Quần áo', description: 'Áo cổ tròn màu trắng, tay ngắn. Nhắn chiều cao, cân nặng để chọn cỡ.' },
    ],
    actions: [],
    banner: 'Săn giá tốt đồ thể thao',
    promotions: [
      { title: 'Vợt pickleball giá tốt', label: 'Giảm đến', highlight: '30%', ctaLabel: 'Xem hàng', note: 'Áp dụng cho vợt pickleball trong danh sách' },
      { title: 'Vợt cầu lông', label: 'Giảm', highlight: '300K', ctaLabel: 'Xem hàng', note: 'Áp dụng cho vợt cầu lông trong danh sách' },
    ],
    homeOrder: ['header', 'banner', 'categories', 'promotions', 'products'],
    categoryGrid: 'grid',
    categoryTitle: 'Danh mục thể thao',
    itemTitle: 'Gợi ý cho bạn',
  },
  {
    slug: 'linh-kien-dien-tu', name: 'Bảng Mạch 68', industry: 'Bán lẻ',
    summary: 'Bán bo mạch, cảm biến, đèn LED và linh kiện điện tử theo từng nhóm.',
    color: '#174689', background: '#edf4fc', tagline: 'Linh kiện cho mạch bạn làm', search: 'Tìm bo mạch, cảm biến, đèn LED',
    sells: 'products',
    categories: ['Bo mạch', 'Cảm biến', 'Đèn LED', 'Linh kiện rời'],
    items: [
      { title: 'Bo mạch thử kèm dây nối', price: 59000, originalPrice: 79000, category: 'Bo mạch', description: 'Bo cắm linh kiện không cần hàn, kèm dây nối. Hợp người mới học lắp mạch.' },
      { title: 'Mô-đun cảm biến chuyển động', price: 39000, originalPrice: 49000, category: 'Cảm biến', description: 'Nhận biết người đi qua, thường dùng cho đèn tự bật và chuông báo.' },
      { title: 'Đèn LED chân cắm', price: 8000, category: 'Đèn LED', description: 'Đèn LED xanh lá, chân dài cắm vừa bo mạch thử. Nhớ lắp kèm điện trở.' },
      { title: 'Bo mạch điều khiển', price: 149000, category: 'Bo mạch', description: 'Có sẵn chân cắm để nối dây. Nhắn cửa hàng thiết bị bạn đang lắp để chọn đúng loại.' },
      { title: 'Tụ điện phân', price: 9000, category: 'Linh kiện rời', description: 'Tụ hình trụ, có cực dương và cực âm. Nhắn trị số và điện áp bạn cần.' },
      { title: 'Bộ dây nối mạch thử', price: 25000, category: 'Linh kiện rời', description: 'Dây nhiều màu, dễ phân biệt khi nối mạch. Cắm vừa bo mạch thử.' },
    ],
    actions: [],
    banner: 'Linh kiện cho góc lắp ráp',
    promotions: [],
    homeOrder: ['header', 'banner', 'categories', 'products'],
    categoryGrid: 'grid',
    categoryTitle: 'Danh mục linh kiện',
    productGrid: 'scroll',
    itemTitle: 'Linh kiện giá tốt',
  },
  {
    slug: 'vai-va-pho', name: 'Vải & Phố', industry: 'Thời trang',
    summary: 'Trưng bày áo khoác, áo len, sơ mi và túi theo từng nhóm để khách dễ chọn đồ.',
    color: '#963e32', background: '#fbf3ec', tagline: 'Đồ dễ mặc, dễ phối', search: 'Tìm áo, sơ mi, túi',
    sells: 'products',
    categories: ['Áo khoác', 'Áo len', 'Áo sơ mi', 'Túi'],
    items: [
      { title: 'Áo khoác màu kem', price: 499000, originalPrice: 649000, category: 'Áo khoác', description: 'Dáng blazer, một hàng nút, màu kem dễ phối. Nhắn số đo vai để chọn cỡ.' },
      { title: 'Áo len màu kem', price: 289000, originalPrice: 369000, category: 'Áo len', description: 'Len đan sợi to, màu kem ấm. Nên giặt tay và phơi ngang để áo giữ dáng.' },
      { title: 'Sơ mi trắng dài tay', price: 279000, category: 'Áo sơ mi', description: 'Cổ bẻ, cài nút trước, tay dài. Mặc đi làm hoặc khoác ngoài áo thun.' },
      { title: 'Túi vải đeo vai', price: 189000, category: 'Túi', description: 'Túi vải phối hai màu, quai màu da. Đựng vừa đồ dùng hằng ngày.' },
      { title: 'Áo len đỏ cài nút', price: 329000, category: 'Áo len', description: 'Cổ chữ V, cài nút trước, len gân màu đỏ. Mặc riêng hay khoác ngoài đều đẹp.' },
      { title: 'Túi vải trơn', price: 159000, category: 'Túi', description: 'Túi vải màu đen, không họa tiết, quai đeo vai. Gấp gọn được khi không dùng.' },
    ],
    actions: [],
    banner: 'Mặc đẹp mỗi ngày',
    categoryGrid: 'grid',
    categoryTitle: 'Chọn theo món',
    itemTitle: 'Đồ dễ phối',
    promotions: [],
    homeOrder: ['header', 'banner', 'categories', 'products'],
  },
  {
    slug: 'gao-dong-que', name: 'Gạo Đồng Quê', industry: 'Siêu thị',
    summary: 'Bán gạo và nếp theo từng loại, có giá theo túi để khách chọn cho bữa cơm nhà.',
    color: '#31573a', background: '#f7f3e6', tagline: 'Gạo và nếp cho bữa cơm nhà', search: 'Tìm gạo dẻo, gạo lứt, gạo nếp',
    sells: 'products',
    categories: ['Gạo dẻo', 'Gạo lứt', 'Gạo nếp', 'Gạo thơm'],
    items: [
      { title: 'Gạo dẻo túi 2 kg', price: 58000, originalPrice: 68000, category: 'Gạo dẻo', description: 'Cơm mềm và dẻo, để nguội vẫn dễ ăn. Khi nấu nên cho ít nước hơn gạo thường.' },
      { title: 'Gạo lứt túi 1 kg', price: 45000, originalPrice: 52000, category: 'Gạo lứt', description: 'Gạo còn lớp cám nâu, nhai có vị bùi. Ngâm trước khi nấu để cơm mềm hơn.' },
      { title: 'Gạo nếp túi 1 kg', price: 39000, category: 'Gạo nếp', description: 'Hạt nếp trắng, tròn. Hợp nấu xôi, làm bánh và nấu chè.' },
      { title: 'Gạo thơm túi 2 kg', price: 69000, category: 'Gạo thơm', description: 'Hạt dài, cơm có mùi thơm nhẹ. Hợp bữa cơm hằng ngày.' },
    ],
    actions: [],
    banner: 'Gạo ngon cho cơm nhà',
    headerVariant: 'h2',
    categoryGrid: 'grid',
    categoryTitle: 'Chọn loại gạo',
    itemTitle: 'Gạo cho bữa cơm nhà',
    promotions: [],
    homeOrder: ['header', 'categories', 'banner', 'products'],
  },
  {
    slug: 'tiem-la-lanh', name: 'Tiệm Lá Lành', industry: 'Bán lẻ',
    summary: 'Trưng bày vật dụng vệ sinh và chăm sóc cá nhân để khách dễ tìm và đặt hàng.',
    color: '#25675e', background: '#eaf5ef', tagline: 'Đồ dùng chăm sóc mỗi ngày', search: 'Tìm bông, khẩu trang, bàn chải',
    sells: 'products',
    categories: ['Bông & tăm', 'Khẩu trang', 'Rửa tay', 'Răng miệng'],
    items: [
      { title: 'Bông miếng tròn', price: 32000, originalPrice: 40000, category: 'Bông & tăm', description: 'Miếng bông tròn màu trắng, dùng lau mặt và tẩy trang.' },
      { title: 'Khẩu trang quai đen', price: 29000, originalPrice: 35000, category: 'Khẩu trang', description: 'Khẩu trang màu xanh, quai chun đen. Dùng một lần rồi bỏ.' },
      { title: 'Nước rửa tay chai vòi nhấn', price: 59000, category: 'Rửa tay', description: 'Chai vòi nhấn, đặt gọn cạnh bồn rửa. Lấy một lượng vừa đủ rồi rửa lại với nước.' },
      { title: 'Bàn chải cán tre', price: 39000, category: 'Răng miệng', description: 'Cán bằng tre, cầm nhẹ tay. Để nơi khô thoáng sau khi dùng.' },
      { title: 'Tăm bông đầu mềm', price: 19000, category: 'Bông & tăm', description: 'Hai đầu bông trắng, dùng khi trang điểm và lau chỗ nhỏ.' },
      { title: 'Khăn lau tay màu xám', price: 42000, category: 'Rửa tay', description: 'Vải kẻ ô màu xám, có thể treo ở bếp hoặc phòng tắm.' },
    ],
    actions: [
      ['Xem sản phẩm', 'grid', 'products'],
      ['Mở giỏ hàng', 'bag', 'cart'],
      ['Xem đơn hàng', 'clipboard', 'orders'],
      ['Xem thông tin', 'leaf', 'about'],
    ],
    banner: 'Chăm sóc mỗi ngày',
    actionVariant: 'card-horizontal',
    categoryGrid: 'grid',
    categoryTitle: 'Chọn đồ dùng',
    itemTitle: 'Đồ dùng hằng ngày',
    promotions: [],
    homeOrder: ['header', 'actions', 'categories', 'banner', 'products'],
  },
  {
    slug: 'tiem-som-mai', name: 'Tiệm Sớm Mai', industry: 'Bán lẻ',
    summary: 'Trưng bày bàn chải, đồ rửa tay, khăn và bình nước theo từng nhóm.',
    color: '#265b7b', background: '#edf6f8', tagline: 'Đồ dùng cho nếp sống hằng ngày', search: 'Tìm bàn chải, xà phòng, khăn',
    sells: 'products',
    categories: ['Răng miệng', 'Rửa tay', 'Khăn', 'Bình nước'],
    items: [
      { title: 'Xà phòng bánh trắng', price: 29000, originalPrice: 39000, category: 'Rửa tay', description: 'Bánh xà phòng màu trắng, cầm vừa tay. Để trên khay ráo nước sau khi dùng.' },
      { title: 'Bộ hai bàn chải trắng', price: 49000, originalPrice: 59000, category: 'Răng miệng', description: 'Hai chiếc bàn chải cán trắng, đủ cho hai người. Nên thay khi lông bàn chải bị tòe.' },
      { title: 'Khăn sọc màu be', price: 55000, category: 'Khăn', description: 'Khăn bông sọc be và trắng, dùng sau khi tắm. Giặt riêng ở lần đầu.' },
      { title: 'Bình nước màu hồng', price: 89000, category: 'Bình nước', description: 'Bình màu hồng, có quai xách trên nắp. Bỏ vừa túi khi đi học, đi làm.' },
      { title: 'Nước rửa tay vòi nhấn', price: 65000, category: 'Rửa tay', description: 'Chai vòi nhấn, lấy bằng một tay. Đặt ở bếp hoặc phòng tắm đều tiện.' },
      { title: 'Khăn cotton trắng', price: 45000, category: 'Khăn', description: 'Khăn cotton dày, màu trắng. Giặt sạch trước khi dùng lần đầu.' },
    ],
    actions: [],
    banner: 'Đồ dùng cho ngày mới',
    promotions: [],
    homeOrder: ['header', 'banner', 'categories', 'products'],
    categoryGrid: 'grid',
    categoryTitle: 'Chọn theo nhu cầu',
    itemTitle: 'Đồ dùng mỗi ngày',
  },
  {
    slug: 'tiem-vay-may', name: 'Tiệm Váy Mây', industry: 'Thời trang',
    summary: 'Trưng bày váy theo kiểu dáng và dịp mặc để khách dễ chọn.',
    color: '#743f68', background: '#f8eff5', tagline: 'Váy cho ngày thường và dịp đặc biệt', search: 'Tìm váy hoa, váy tay dài, váy dự tiệc',
    sells: 'products',
    categories: ['Váy tay dài', 'Váy hoa', 'Váy dự tiệc', 'Váy dạo phố'],
    items: [
      { title: 'Váy kem hàng nút', price: 449000, originalPrice: 549000, category: 'Váy tay dài', description: 'Tay dài, hàng nút dọc thân trước, chân váy xòe dài. Hợp chụp ảnh và dự tiệc nhẹ.' },
      { title: 'Váy hoa nhí màu be', price: 369000, originalPrice: 449000, category: 'Váy hoa', description: 'Hoa nhí trên nền be, cổ chữ V cài nút, tay lỡ. Mặc đi làm hay dạo phố đều hợp.' },
      { title: 'Váy đen dáng dài', price: 590000, category: 'Váy dự tiệc', description: 'Váy đen dài chạm gót, kèm khăn voan mỏng. Hợp tiệc tối.' },
      { title: 'Váy hai dây màu đất', price: 329000, category: 'Váy dạo phố', description: 'Hai dây mảnh, thân trước đắp chéo, màu cam đất. Khoác thêm áo mỏng khi trời mát.' },
      { title: 'Váy hồng trễ vai', price: 499000, category: 'Váy dự tiệc', description: 'Trễ vai, tay bèo, màu hồng nhạt. Hợp dự tiệc và chụp ảnh ngoài trời.' },
      { title: 'Váy trắng xòe', price: 419000, category: 'Váy dạo phố', description: 'Tay voan dài, chân váy xòe rộng. Đi cùng giày thể thao hay giày cao gót đều đẹp.' },
    ],
    actions: [],
    banner: 'Chọn váy theo dịp',
    promotions: [],
    homeOrder: ['header', 'banner', 'categories', 'products'],
    categoryGrid: 'grid',
    categoryTitle: 'Tìm theo kiểu váy',
    itemTitle: 'Váy dễ chọn',
  },
  {
    slug: 'lanh-studio', name: 'Lanh Studio', industry: 'Thời trang',
    summary: 'Trưng bày trang phục, túi, giày và phụ kiện nữ theo từng nhóm để khách dễ phối đồ.',
    color: '#6f4e37', background: '#f8f4ef', tagline: 'Trang phục và phụ kiện cho nàng', search: 'Tìm đầm, túi, giày',
    sells: 'products',
    categories: ['Trang phục', 'Túi xách', 'Giày dép', 'Phụ kiện'],
    items: [
      { title: 'Đầm linen dáng suông', price: 590000, originalPrice: 690000, category: 'Trang phục', description: 'Vải linen màu nâu, tay bồng, có túi hai bên. Dáng rộng, mặc thoải mái cả ngày.' },
      { title: 'Áo blazer màu be', price: 650000, category: 'Trang phục', description: 'Dáng dài, ve áo bản to, màu be. Mặc cùng quần âu hoặc chân váy.' },
      { title: 'Túi đeo chéo da', price: 450000, originalPrice: 550000, category: 'Túi xách', description: 'Túi da đỏ phối nâu, nắp gài khóa, dây đeo dài. Tránh để túi bị ướt.' },
      { title: 'Ví da cài nút', price: 220000, category: 'Túi xách', description: 'Ví da nhỏ gọn, cài nút bấm. Nhắn cửa hàng để chọn màu nâu đậm hoặc nâu sáng.' },
      { title: 'Giày búp bê quai ngang', price: 390000, category: 'Giày dép', description: 'Mũi tròn, quai cài ngang cổ chân, màu đen. Nhắn chiều dài bàn chân để chọn cỡ.' },
      { title: 'Mũ cói vành rộng', price: 180000, category: 'Phụ kiện', description: 'Vành rộng che nắng, dải nơ chấm bi. Hợp đi biển và dạo phố.' },
    ],
    actions: [],
    banner: 'Nét riêng của nàng',
    promotions: [],
    cta: { title: 'Cần tư vấn phối đồ?', subtitle: 'Nhắn để chọn cỡ và màu', buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' } },
    homeOrder: ['header', 'banner', 'categories', 'products', 'cta'],
    categoryGrid: 'grid',
    categoryTitle: 'Chọn theo danh mục',
    itemTitle: 'Gợi ý cho bạn',
  },
  {
    slug: 'suong-beauty', name: 'Sương Beauty', industry: 'Spa / Salon',
    summary: 'Trưng bày mỹ phẩm và đồ chăm sóc theo từng nhóm để khách dễ chọn và đặt hàng.',
    color: '#9c3652', background: '#fdf4f4', tagline: 'Mỹ phẩm và chăm sóc da', search: 'Tìm serum, son, nước hoa',
    sells: 'products',
    categories: ['Chăm sóc da', 'Chăm sóc tóc', 'Nước hoa', 'Trang điểm'],
    items: [
      { title: 'Gel rửa mặt dịu nhẹ', price: 159000, originalPrice: 189000, category: 'Chăm sóc da', description: 'Chai vòi nhấn, dùng sáng và tối. Thử trước trên một vùng da nhỏ nếu da bạn dễ kích ứng.' },
      { title: 'Son thỏi đỏ hồng', price: 249000, originalPrice: 299000, category: 'Trang điểm', description: 'Son thỏi sắc đỏ hồng, tô được cả môi và viền. Nhắn cửa hàng để xem màu thật.' },
      { title: 'Serum dưỡng ẩm', price: 320000, category: 'Chăm sóc da', description: 'Chai có ống nhỏ giọt, dễ lấy vừa đủ. Dùng sau bước rửa mặt, trước kem dưỡng.' },
      { title: 'Phấn má hồng', price: 189000, category: 'Trang điểm', description: 'Phấn nén màu hồng cam, hợp trang điểm hằng ngày. Dùng cọ tán nhẹ từ gò má ra ngoài.' },
      { title: 'Dầu gội cho tóc mềm', price: 175000, category: 'Chăm sóc tóc', description: 'Chai vòi nhấn, dùng cho cả nhà. Xoa đều trên tóc ướt rồi xả sạch.' },
      { title: 'Nước hoa hương hoa nhẹ', price: 450000, originalPrice: 520000, category: 'Nước hoa', description: 'Hương hoa nhẹ, chai thủy tinh nắp vàng. Xịt lên cổ tay và sau tai.' },
    ],
    actions: [],
    banner: 'Dịu dàng cho làn da',
    promotions: [
      { title: 'Mua 2 món chăm sóc da', label: 'Chỉ tuần này', highlight: '10%', ctaLabel: 'Xem ngay' },
      { title: 'Quà cho đơn đầu tiên', label: 'Khách mới', highlight: '20K', ctaLabel: 'Xem ngay' },
    ],
    cta: { title: 'Chưa biết chọn loại nào?', subtitle: 'Nhắn để được gợi ý theo loại da', buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' } },
    homeOrder: ['header', 'banner', 'categories', 'cta', 'products', 'promotions', 'news'],
    categoryGrid: 'grid',
    categoryTitle: 'Chọn theo danh mục',
    itemTitle: 'Gợi ý hôm nay',
    newsTitle: 'Mẹo làm đẹp',
    news: [
      {
        title: 'Ba bước chăm da buổi tối', tag: 'Chăm sóc da', publishedAt: '2026-12-20',
        body: 'Bắt đầu bằng việc làm sạch lớp trang điểm và bụi bẩn, sau đó rửa mặt nhẹ nhàng và thoa kem dưỡng. Khi thử sản phẩm mới, hãy dùng một lượng nhỏ trước để xem da có hợp không.',
      },
      {
        title: 'Gỡ rối tóc sao cho nhẹ tay', tag: 'Chăm sóc tóc', publishedAt: '2026-12-18',
        body: 'Nên gỡ từ phần ngọn trước rồi mới chải dần lên chân tóc. Tóc ướt thường yếu hơn, vì vậy hãy dùng lược thưa và chải chậm để hạn chế đứt gãy.',
      },
    ],
  },
  ...banLeA,
  ...banLeB,
  ...banLeC,
  {
    slug: 'an-cu', name: 'An Cư Land', industry: 'Bất động sản',
    summary: 'Giới thiệu tin thuê nhà theo loại hình và nhận liên hệ xem nhà qua Zalo.',
    color: '#9a6f2b', background: '#fbf6ec', tagline: 'Tìm chỗ ở theo nhu cầu', search: 'Tìm căn hộ, nhà phố, đất nền',
    sells: 'products',
    categories: ['Biệt thự', 'Căn hộ', 'Nhà phố', 'Đất nền', 'Cho thuê'],
    items: [
      { title: 'Biệt thự sân vườn cho thuê', price: 26000000, category: 'Biệt thự', unit: 'Thuê theo tháng', description: 'Giá minh họa, thay bằng giá thật của bạn. Giá tính theo tháng.' },
      { title: 'Căn hộ 2 phòng ngủ gần công viên', price: 12500000, category: 'Căn hộ', unit: 'Thuê theo tháng', description: 'Giá minh họa, thay bằng giá thật của bạn. Giá tính theo tháng.' },
      { title: 'Nhà phố có sân trước cho thuê', price: 18500000, category: 'Nhà phố', unit: 'Thuê theo tháng', description: 'Giá minh họa, thay bằng giá thật của bạn. Giá tính theo tháng.' },
      { title: 'Đất trống ven khu dân cư cho thuê', price: 6500000, category: 'Đất nền', unit: 'Thuê theo tháng', description: 'Giá minh họa, thay bằng giá thật của bạn. Giá tính theo tháng.' },
      { title: 'Căn hộ nhỏ có bếp riêng cho thuê', price: 7500000, category: 'Cho thuê', unit: 'Thuê theo tháng', description: 'Giá minh họa, thay bằng giá thật của bạn. Giá tính theo tháng.' },
      { title: 'Căn hộ có phòng khách rộng', price: 15500000, category: 'Căn hộ', unit: 'Thuê theo tháng', description: 'Giá minh họa, thay bằng giá thật của bạn. Giá tính theo tháng.' },
    ],
    actions: [],
    banner: 'Tìm nơi bạn muốn ở',
    promotions: [],
    cta: { title: 'Hẹn xem nhà', subtitle: 'Nhắn để trao đổi thời gian xem', buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' } },
    homeOrder: ['header', 'banner', 'categories', 'products', 'cta'],
    categoryGrid: 'grid',
    categoryTitle: 'Chọn loại nhà đất',
    itemTitle: 'Tin đăng mới',
    productGrid: 'scroll',
  },
  {
    slug: 'dat-lanh', name: 'Hiên Nhà Mới', industry: 'Bất động sản',
    summary: 'Giới thiệu dự án, mức giữ chỗ minh họa và nhận tư vấn qua Zalo.',
    color: '#1f3a5f', background: '#eef2f8', tagline: 'Tìm nhà theo nhu cầu', search: 'Tìm căn hộ, nhà có sân',
    sells: 'products',
    categories: ['Căn hộ', 'Chung cư', 'Nhà có sân', 'Căn thông tầng'],
    items: [
      { title: 'Căn hộ ban công rộng', price: 7500000, category: 'Căn hộ', unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Đây là mức giữ chỗ minh họa.' },
      { title: 'Chung cư có sân chung', price: 5000000, category: 'Chung cư', unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Đây là mức giữ chỗ minh họa.' },
      { title: 'Nhà có sân nhìn ra vườn', price: 9500000, category: 'Nhà có sân', unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Đây là mức giữ chỗ minh họa.' },
      { title: 'Căn hộ góc nhiều ánh sáng', price: 8000000, category: 'Căn hộ', unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Đây là mức giữ chỗ minh họa.' },
      { title: 'Căn thông tầng trần cao', price: 9000000, category: 'Căn thông tầng', unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Đây là mức giữ chỗ minh họa.' },
      { title: 'Chung cư có ban công', price: 7000000, category: 'Chung cư', unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Đây là mức giữ chỗ minh họa.' },
    ],
    actions: [
      ['Dự án', 'grid', 'products'],
      ['Tư vấn Zalo', 'chat', 'chat_oa'],
      ['Giới thiệu', 'home', 'about'],
    ],
    banner: 'Khám phá dự án nhà ở',
    promotions: [
      { title: 'Xem thông tin dự án', label: 'Tìm nhà', highlight: 'Theo loại nhà', note: 'Xem ảnh và giá minh họa', ctaLabel: 'Xem dự án' },
      { title: 'Trao đổi trước khi giữ chỗ', label: 'Tư vấn', highlight: 'Hẹn xem nhà', note: 'Hỏi thêm qua Zalo', ctaLabel: 'Chat Zalo', link: { kind: 'chat_oa' } },
    ],
    promotionTitle: 'Hướng dẫn xem nhà',
    benefits: [
      { title: 'Chọn loại nhà', icon: 'grid' },
      { title: 'Xem giá giữ chỗ', icon: 'tag' },
      { title: 'Nhắn hỏi thêm', icon: 'message' },
    ],
    cta: {
      variant: 'banner', title: 'Đăng ký tư vấn', subtitle: 'Nhắn để trao đổi nhu cầu và hẹn xem nhà.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
      style: { titleColor: '#f8ebd4' },
    },
    headerVariant: 'h2',
    actionColumns: 3,
    homeOrder: ['header', 'banner', 'actions', 'products', 'promotions', 'benefits', 'cta'],
    itemTitle: 'Giá giữ chỗ minh họa',
    productGrid: 'grid-3',
  },
  {
    slug: 'song-xanh', name: 'Sông Xanh Residence', industry: 'Bất động sản',
    summary: 'Giới thiệu căn hộ ven sông, mức giữ chỗ minh họa và nhận tư vấn qua Zalo.',
    color: '#14506b', background: '#eaf4f7', tagline: 'Căn hộ ven sông', search: 'Tìm theo loại căn hộ',
    sells: 'products',
    categories: ['Căn ven sông', 'Studio', 'Căn thông tầng', 'Căn có sân'],
    items: [
      { title: 'Căn hộ có phòng khách nhìn ra sông', category: 'Căn ven sông', price: 18000000, unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Số tiền hiển thị là mức giữ chỗ minh họa.' },
      { title: 'Studio có bếp và bàn ăn', category: 'Studio', price: 8500000, unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Số tiền hiển thị là mức giữ chỗ minh họa.' },
      { title: 'Căn thông tầng có cầu thang xoắn', category: 'Căn thông tầng', price: 21000000, unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Số tiền hiển thị là mức giữ chỗ minh họa.' },
      { title: 'Căn tầng trệt mở ra sân xanh', category: 'Căn có sân', price: 15000000, unit: 'Giữ chỗ', description: 'Giá minh họa, thay bằng giá thật của bạn. Số tiền hiển thị là mức giữ chỗ minh họa.' },
    ],
    actions: [
      ['Giới thiệu', 'home', 'about'],
      ['Xem căn hộ', 'grid', 'products'],
      ['Tin dự án', 'news', 'news'],
      ['Hẹn xem nhà', 'calendar', 'chat_oa'],
      ['Hỏi về giữ chỗ', 'chat', 'chat_oa'],
    ],
    banner: 'Sống bên bờ sông. Khám phá các loại căn',
    promotions: [],
    news: [
      {
        title: 'Dạo quanh không gian xanh', tag: 'Không gian sống', publishedAt: '2026-12-16',
        body: 'Khi đi xem nhà, hãy đi thử từ sảnh đến sân chung. Bạn có thể để ý bóng mát, chỗ ngồi và lối đi. Hình ảnh dùng để minh họa.',
      },
      {
        title: 'Chuẩn bị khi đi xem căn hộ', tag: 'Hướng dẫn', publishedAt: '2026-12-16',
        body: 'Ghi trước những điều bạn muốn xem, như ánh sáng, ban công và cách bố trí bếp. Nhắn qua Zalo để trao đổi về loại căn và thời gian xem nhà.',
      },
    ],
    cta: {
      title: 'Nhận thông tin dự án', subtitle: 'Nhắn qua Zalo để hỏi về loại căn và hẹn xem nhà.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
    actionVariant: 'icon-square',
    actionColumns: 3,
    homeOrder: ['header', 'banner', 'actions', 'products', 'categories', 'news', 'cta'],
    productGrid: 'feature',
    productLimit: 1,
    itemTitle: 'Căn hộ nổi bật',
    categoryGrid: 'image-cards',
    categoryTitle: 'Loại hình căn hộ',
  },
  {
    slug: 'phong-kham-tam-duc', name: 'Tâm Đức Clinic', industry: 'Y tế',
    summary: 'Giới thiệu dịch vụ khám gia đình, đặt lịch theo giờ và nhận câu hỏi qua Zalo.',
    color: '#3b3a8f', background: '#f3f3fb', tagline: 'Khám sức khỏe cho cả nhà', search: 'Tìm dịch vụ khám',
    sells: 'services', categories: [],
    items: [
      { title: 'Khám tổng quát', price: 200000, durationMin: 30 },
      { title: 'Khám nhi', price: 200000, durationMin: 30 },
      { title: 'Tư vấn dinh dưỡng', price: 250000, durationMin: 45 },
      { title: 'Kiểm tra sức khỏe định kỳ', price: 350000, durationMin: 45 },
    ],
    actions: [
      ['Đặt lịch khám', 'calendar', 'services'],
      ['Xem lịch hẹn', 'clipboard', 'orders'],
      ['Hỏi phòng khám', 'message', 'chat_oa'],
    ],
    banner: 'Khám sức khỏe cho cả nhà',
    promotions: [],
    actionVariant: 'icon-square',
    actionColumns: 3,
    homeOrder: ['header', 'banner', 'actions', 'services', 'cta'],
    itemTitle: 'Dịch vụ khám · Giá minh họa',
    cta: {
      title: 'Bạn cần hỏi trước khi đến?', subtitle: 'Nhắn phòng khám để hỏi về thời gian và dịch vụ.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
  },
  {
    slug: 'phong-kham-nang-am', name: 'Nắng Ấm Clinic', industry: 'Y tế',
    summary: 'Giới thiệu dịch vụ khám và gói khám, nhận lịch hẹn và tư vấn qua Zalo.',
    color: '#9c2f4f', background: '#fdf2f4', tagline: 'Chọn lịch khám cho cả nhà', search: 'Tìm dịch vụ khám',
    sells: 'services', categories: [],
    items: [
      { title: 'Khám phụ khoa', price: 300000, durationMin: 30 },
      { title: 'Khám da liễu', price: 250000, durationMin: 30 },
      { title: 'Khám răng', price: 200000, durationMin: 30 },
      { title: 'Khám gia đình', price: 350000, durationMin: 45 },
    ],
    actions: [
      ['Đặt lịch', 'calendar', 'services'],
      ['Gói ưu đãi', 'percent', 'promotions'],
      ['Nhắn tư vấn', 'message', 'chat_oa'],
    ],
    banner: 'Chọn lịch khám cho cả nhà',
    promotions: [
      { title: 'Gói khám sức khỏe định kỳ', label: 'Gói khám', highlight: 'Khám định kỳ', ctaLabel: 'Xem dịch vụ' },
      { title: 'Gói đo huyết áp và tư vấn', label: 'Gói khám', highlight: 'Đo huyết áp và tư vấn', ctaLabel: 'Xem dịch vụ' },
    ],
    headerVariant: 'h1',
    actionVariant: 'icon-circle',
    actionColumns: 3,
    homeOrder: ['header', 'actions', 'banner', 'promotions', 'services', 'cta'],
    promotionTitle: 'Gói ưu đãi',
    itemTitle: 'Dịch vụ khám · Giá minh họa',
    cta: {
      variant: 'banner',
      title: 'Bạn muốn hỏi trước khi đến?', subtitle: 'Nhắn phòng khám để hỏi giờ khám và dịch vụ.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
  },
  {
    slug: 'da-khoa-la-non', name: 'Lá Non Care', industry: 'Y tế',
    summary: 'Giới thiệu dịch vụ khám, nhận lịch hẹn và hướng dẫn khách chuẩn bị trước khi đến.',
    color: '#0f766e', background: '#eef7f5', tagline: 'Chọn giờ khám phù hợp với bạn', search: 'Tìm dịch vụ khám',
    sells: 'services', categories: [],
    items: [
      { title: 'Khám tổng quát', price: 200000, durationMin: 30 },
      { title: 'Khám răng', price: 220000, durationMin: 30 },
      { title: 'Khám mắt', price: 230000, durationMin: 30 },
      { title: 'Tư vấn dinh dưỡng', price: 250000, durationMin: 45 },
      { title: 'Tư vấn xét nghiệm', price: 240000, durationMin: 30 },
      { title: 'Vật lý trị liệu', price: 320000, durationMin: 45 },
    ],
    actions: [
      ['Đặt lịch khám', 'calendar', 'services'],
      ['Tin sức khỏe', 'clipboard', 'news'],
      ['Nhắn tư vấn', 'message', 'chat_oa'],
    ],
    banner: 'Chọn giờ khám phù hợp với bạn',
    promotions: [],
    headerVariant: 'h2',
    actionVariant: 'icon-circle',
    actionColumns: 3,
    homeOrder: ['header', 'banner', 'actions', 'services', 'news', 'benefits', 'cta'],
    itemTitle: 'Dịch vụ khám · Giá minh họa',
    newsTitle: 'Tin sức khỏe',
    news: [
      {
        title: 'Giấy tờ cần mang khi đi khám', tag: 'Chuẩn bị đi khám', publishedAt: '2026-12-16',
        body: 'Trước khi đi, hãy xem lại tin nhắn xác nhận lịch hẹn và mang giấy tờ tùy thân. Nếu phòng khám đã nhắc mang giấy tờ cụ thể, hãy để sẵn cùng nhau để tiện làm thủ tục tại quầy.',
      },
      {
        title: 'Đến trước giờ hẹn bao lâu?', tag: 'Chuẩn bị đi khám', publishedAt: '2026-12-16',
        body: 'Xem giờ hẹn và địa chỉ trong tin nhắn xác nhận. Hãy tính thêm thời gian gửi xe và làm thủ tục. Nếu chưa rõ nên đến sớm bao lâu hoặc có thể đến muộn, hãy nhắn phòng khám để hỏi trước.',
      },
    ],
    benefits: [
      { title: 'Chọn dịch vụ', icon: 'clipboard' },
      { title: 'Chọn giờ', icon: 'calendar' },
      { title: 'Đến khám', icon: 'pin' },
    ],
    cta: {
      variant: 'banner',
      title: 'Bạn muốn hỏi trước khi đến?', subtitle: 'Nhắn phòng khám để hỏi giờ khám và dịch vụ.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
  },
  {
    slug: 'nha-xe-duong-may', name: 'Xe Đường Mây', industry: 'Vận tải',
    summary: 'Giới thiệu tuyến và giờ chạy, nhận đặt giữ chỗ và tư vấn qua Zalo.',
    color: '#b4530f', background: '#fdf6ee', tagline: 'Đặt giữ chỗ trước giờ xe chạy', search: 'Tìm tuyến xe',
    sells: 'services', categories: [],
    items: [
      { title: 'Sài Gòn → Đà Lạt', price: 300000, durationMin: 30 },
      { title: 'Đà Lạt → Sài Gòn', price: 300000, durationMin: 30 },
      { title: 'Sài Gòn → Nha Trang', price: 280000, durationMin: 30 },
      { title: 'Nha Trang → Sài Gòn', price: 280000, durationMin: 30 },
    ],
    actions: [
      ['Xem tuyến', 'grid', 'services'],
      ['Lịch đã đặt', 'calendar', 'orders'],
      ['Ưu đãi', 'percent', 'promotions'],
      ['Nhắn nhà xe', 'message', 'chat_oa'],
    ],
    banner: 'Giữ chỗ xe khách ngay trên Zalo',
    promotions: [
      { title: 'Đi hai chiều, giảm giá lượt về', label: 'Giảm', highlight: '10%', ctaLabel: 'Xem tuyến', note: 'Áp dụng khi đặt cả lượt đi và lượt về' },
    ],
    homeOrder: ['header', 'banner', 'actions', 'services', 'promotions', 'benefits', 'news', 'cta'],
    itemTitle: 'Xe giường nằm · Giá minh họa',
    newsTitle: 'Lưu ý khi đi xe',
    news: [
      {
        title: 'Nên đến điểm đón trước bao lâu?', tag: 'Trước chuyến đi', publishedAt: '2026-12-20',
        body: 'Xem giờ xe chạy và điểm đón trong tin nhắn xác nhận của nhà xe. Hãy tính thêm thời gian đi đến điểm đón và gửi hành lý. Nếu có thể đến trễ, gọi nhà xe càng sớm càng tốt.',
      },
      {
        title: 'Chuẩn bị gì cho chuyến đi đêm?', tag: 'Trước chuyến đi', publishedAt: '2026-12-20',
        body: 'Mang theo áo ấm mỏng, sạc điện thoại và thuốc bạn đang dùng. Để giấy tờ, tiền và đồ có giá trị trong túi nhỏ giữ bên người, không gửi dưới hầm xe.',
      },
    ],
    benefits: [
      { title: 'Chọn tuyến', icon: 'pin' },
      { title: 'Chọn giờ', icon: 'calendar' },
      { title: 'Chờ nhà xe gọi', icon: 'message' },
    ],
    cta: {
      variant: 'banner',
      title: 'Chưa rõ điểm đón?', subtitle: 'Nhắn nhà xe để hỏi giờ chạy, điểm đón và chỗ còn trống.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
  },
  ...cauVong,
  ...banMai,
  ...gocTuHoc,
];

export const findTemplate = (slug: string) => TEMPLATES.find((t) => t.slug === slug);

function actionLink(to: Action[2], postIds?: PostIds): Link {
  if (to === 'chat_oa') return { kind: to };
  if (typeof to === 'string') return { kind: 'page', page: to };
  const id = postIds?.get(to.post);
  return id ? { kind: 'post', id } : { kind: 'page', page: 'news' };
}

/** `postIds` là id thật (hoặc id xem trước) của các bài viết; thiếu thì lối tắt tới bài viết mở trang Tin tức. */
export function templateConfig(t: TemplateDef, shopName: string, postIds?: PostIds): AppConfigInput {
  const services = t.sells === 'services';
  type HomeBlock = AppConfigInput['pages']['home']['blocks'][number];
  const { variant: ctaVariant = 'card', ...ctaProps } = t.cta ?? {};
  const blocks: Partial<Record<HomeBlockId, HomeBlock>> = {
    header: { id: 'header', type: 'header', variant: t.headerVariant ?? 'h1', props: { title: shopName, subtitle: t.tagline, searchPlaceholder: t.search, verified: true } },
    banner: { id: 'banner', type: 'banner', variant: t.bannerVariant ?? '16:9', props: {} },
    actions: t.actions.length ? {
      id: 'actions', type: 'quick_actions', variant: t.actionVariant ?? 'icon-circle',
      props: { columns: t.actionColumns ?? 4, items: t.actions.map(([label, icon, to]) => ({ label, icon, link: actionLink(to, postIds) })) },
    } : undefined,
    categories: t.categories.length ? {
      id: 'categories', type: 'category_grid', variant: t.categoryGrid ?? 'scroll',
      props: { title: t.categoryTitle ?? 'Danh mục' },
    } : undefined,
    services: { id: 'services', type: 'service_grid', variant: 'grid-2', props: { title: t.itemTitle ?? 'Dịch vụ nổi bật', source: { kind: 'latest', limit: Math.max(4, t.items.length) } } },
    products: { id: 'products', type: 'product_grid', variant: t.productGrid ?? 'grid-2', props: { title: t.itemTitle ?? 'Sản phẩm bán chạy', source: { kind: 'latest', limit: t.productLimit ?? Math.max(4, t.items.length) } } },
    news: t.news?.length ? { id: 'news', type: 'news', variant: t.newsVariant ?? 'cards', props: { title: t.newsTitle ?? 'Tin tức dự án' } } : undefined,
    cta: t.cta ? { id: 'cta', type: 'cta', variant: ctaVariant, props: ctaProps } : undefined,
    benefits: t.benefits ? { id: 'benefits', type: 'benefits', variant: t.benefitsVariant ?? 'row', props: { items: t.benefits } } : undefined,
    featured: t.featured ? { id: 'featured', type: 'product_grid', variant: t.featured.variant ?? 'scroll', props: { title: t.featured.title, source: { kind: 'featured', limit: 8 } } } : undefined,
    partners: t.partners ? { id: 'partners', type: 'partners', variant: t.partners.variant ?? 'row', props: { title: t.partners.title, items: t.partners.names.map((name) => ({ name })) } } : undefined,
    oa: t.oa ? {
      id: 'oa', type: 'cta_oa', variant: t.oa.variant ?? 'card',
      props: { title: t.oa.title, buttonLabel: t.oa.buttonLabel, action: t.oa.variant === 'chat' ? 'chat' : 'follow', ...(t.oa.description ? { description: t.oa.description } : {}) },
    } : undefined,
    promotions: { id: 'promotions', type: 'promotion', variant: t.promotionVariant ?? 'cards', props: { title: t.promotionTitle ?? 'Ưu đãi', limit: 3 } },
  };
  const order = t.homeOrder ?? ['header', 'banner', 'actions', 'categories', t.sells, 'promotions'];
  const shape = NAV_SHAPES[t.slug];
  return {
    schemaVersion: 1,
    theme: { primaryColor: t.color, radius: 14 },
    ...(t.miniChat ? { features: { miniChat: true } } : {}),
    navigation: {
      items: t.navigation ?? [
        { page: 'home', label: 'Trang chủ' },
        { page: t.sells, label: services ? 'Dịch vụ' : 'Sản phẩm' },
        services ? { page: 'orders', label: 'Lịch hẹn' } : { page: 'cart', label: 'Giỏ hàng' },
        { page: 'account', label: 'Cá nhân' },
      ],
      ...(shape ? { style: { shape } } : {}),
    },
    pages: {
      home: {
        background: { kind: 'color', color: t.background },
        blocks: order.flatMap((id) => blocks[id] ?? []),
      },
    },
  };
}

export interface TemplateEntry {
  kind: ContentKind;
  title: string;
  data: Record<string, unknown>;
  /** Số thứ tự ảnh trong mẫu; cũng là địa chỉ ảnh xem trước. */
  image: number;
  sortOrder: number;
  /** Tên danh mục chứa (sản phẩm). Danh mục luôn đứng trước sản phẩm trong danh sách. */
  category?: string;
}

/** Nội dung mẫu: dùng chung cho xem trước và khi sao chép vào cửa hàng. */
export function templateContent(t: TemplateDef): TemplateEntry[] {
  const main: Link = { kind: 'page', page: t.sells };
  const out: Omit<TemplateEntry, 'image'>[] = [
    ...[t.banner, ...(t.moreBanners ?? [])].map((title, sortOrder) => ({ kind: 'banner' as const, title, data: { link: t.bannerPage ? { kind: 'page' as const, page: t.bannerPage } : main }, sortOrder })),
    ...t.categories.map((title, i) => ({ kind: 'category' as const, title, data: {}, sortOrder: i })),
    ...t.items.map((item, i) => ({
      kind: t.sells === 'services' ? ('service' as const) : ('product' as const),
      title: item.title,
      data: {
        price: item.price,
        ...(item.featured ? { featured: true } : {}),
        ...(item.unit ? { unit: item.unit } : {}),
        ...(item.description ? { description: item.description } : {}),
        ...(item.originalPrice ? { originalPrice: item.originalPrice } : {}),
        ...(t.sells === 'services' ? { durationMin: item.durationMin ?? 60 } : {}),
      },
      sortOrder: i,
      ...(item.category ? { category: item.category } : {}),
    })),
    ...(t.news ?? []).map(({ title, ...data }, sortOrder) => ({
      kind: 'post' as const,
      title,
      data,
      sortOrder,
    })),
    ...t.promotions.map(({ title, link = main, ...data }, sortOrder) => ({
      kind: 'promotion' as const,
      title,
      data: { ...data, link },
      sortOrder,
    })),
  ];
  return out.map((e, image) => ({ ...e, image }));
}
