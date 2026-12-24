import type { TemplateDef } from './catalog';

/** Mẫu ngành Giáo dục cho phụ huynh, ghép vào TEMPLATES ở catalog.ts. Không có số liệu riêng của học sinh (ADR-010). */
export const banMai: readonly TemplateDef[] = [
  {
    slug: 'truong-ban-mai', name: 'Trường Ban Mai', industry: 'Giáo dục',
    summary: 'Đăng thông báo, thời khóa biểu, thực đơn cho phụ huynh và nhận đăng ký hoạt động sau giờ học.',
    color: '#0e7490', background: '#ecfafc', tagline: 'Kênh thông tin cho phụ huynh', search: 'Tìm hoạt động sau giờ học',
    sells: 'services', categories: [],
    items: [
      { title: 'Vẽ và tô màu', price: 80000, durationMin: 60 },
      { title: 'Cờ vua', price: 80000, durationMin: 60 },
      { title: 'Làm quen đàn piano', price: 120000, durationMin: 45 },
      { title: 'Bóng rổ', price: 80000, durationMin: 60 },
    ],
    actions: [
      ['Thông báo', 'news', 'news'],
      ['Thời khóa biểu', 'calendar', { post: 'Thời khóa biểu' }],
      ['Thực đơn tuần', 'clipboard', { post: 'Thực đơn tuần' }],
      ['Xin nghỉ', 'message', 'chat_oa'],
    ],
    banner: 'Cùng con đến trường',
    bannerPage: 'news',
    promotions: [],
    homeOrder: ['header', 'banner', 'actions', 'news', 'services', 'cta'],
    itemTitle: 'Sau giờ học · Giá minh họa',
    newsTitle: 'Bản tin phụ huynh',
    newsVariant: 'list',
    news: [
      {
        title: 'Họp phụ huynh đầu học kỳ', tag: 'Thông báo', publishedAt: '2026-12-24',
        body: 'Nhà trường mời phụ huynh đến lớp của con để gặp giáo viên chủ nhiệm.\n\nNội dung:\n• Kế hoạch học tập của học kỳ\n• Giờ đón, trả và người đón con\n• Hoạt động sau giờ học\n\nNếu không đến được, phụ huynh nhắn nhà trường qua Zalo để nhận lại nội dung buổi họp.',
      },
      {
        title: 'Đồ dùng con cần chuẩn bị', tag: 'Thông báo', publishedAt: '2026-12-24',
        body: 'Phụ huynh giúp con chuẩn bị:\n• Bút chì, tẩy, thước kẻ\n• Hộp màu và vở vẽ\n• Bình nước cá nhân\n• Một bộ quần áo để thay\n\nNên ghi tên và lớp của con lên từng món để dễ tìm khi thất lạc.',
      },
      {
        title: 'Thời khóa biểu', tag: 'Lịch học', publishedAt: '2026-12-24',
        body: 'Thứ Hai: Chào cờ, Toán, Tiếng Việt, Mỹ thuật\nThứ Ba: Tiếng Việt, Toán, Tiếng Anh, Thể dục\nThứ Tư: Toán, Tiếng Việt, Âm nhạc, Đọc sách\nThứ Năm: Tiếng Anh, Toán, Tiếng Việt, Thể dục\nThứ Sáu: Tiếng Việt, Toán, Trải nghiệm, Sinh hoạt lớp\n\nHôm có Thể dục, con mang giày thể thao.',
      },
      {
        title: 'Thực đơn tuần', tag: 'Bữa trưa', publishedAt: '2026-12-24',
        body: 'Thứ Hai: Cơm, thịt kho trứng, canh rau ngót, chuối\nThứ Ba: Cơm, cá sốt cà chua, canh bí đỏ, dưa hấu\nThứ Tư: Bún gà, rau luộc, sữa chua\nThứ Năm: Cơm, đậu hũ nhồi thịt, canh cải, cam\nThứ Sáu: Cơm, gà rim, canh chua, thanh long\n\nCon dị ứng món nào, phụ huynh nhắn nhà trường trước khi đăng ký bữa trưa.',
      },
    ],
    navigation: [
      { page: 'home', label: 'Trang chủ' }, { page: 'news', label: 'Thông báo' }, { page: 'account', label: 'Cá nhân' },
    ],
    cta: {
      variant: 'banner',
      title: 'Cần trao đổi với nhà trường?', subtitle: 'Nhắn để xin nghỉ, hỏi lịch học hoặc báo người đón con.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
  },
];
