import type { TemplateDef } from './catalog';

/** Trường Cầu Vồng (ngành Giáo dục), ghép vào TEMPLATES ở catalog.ts. */
export const cauVong: readonly TemplateDef[] = [
  {
    slug: 'truong-cau-vong', name: 'Trường Cầu Vồng', industry: 'Giáo dục',
    summary: 'Giới thiệu trường, nhận lịch tham quan theo cấp học, đăng thông báo và tra hồ sơ nhập học.',
    color: '#1d4ed8', background: '#eef4ff', tagline: 'Học vui mỗi ngày', search: 'Tìm cấp học, thông báo',
    // Trường không bán qua giỏ hàng: mỗi cấp học là một lịch tham quan, giá 0đ là phí tham quan. Học phí hỏi qua Zalo.
    sells: 'services', categories: [],
    items: [
      { title: 'Thăm lớp mầm non', price: 0, durationMin: 45 },
      { title: 'Thăm lớp tiểu học', price: 0, durationMin: 45 },
      { title: 'Thăm lớp THCS', price: 0, durationMin: 60 },
      { title: 'Thăm lớp THPT', price: 0, durationMin: 60 },
    ],
    actions: [
      ['Đặt lịch tham quan', 'calendar', 'services'],
      ['Tin nhà trường', 'news', 'news'],
      ['Tra hồ sơ', 'search', 'lookup'],
      ['Nhắn trường', 'message', 'chat_oa'],
    ],
    banner: 'Mời bạn đến thăm trường',
    moreBanners: ['Tìm lớp hợp với con'],
    promotions: [
      { title: 'Anh chị em cùng trường', label: 'Giảm học phí', highlight: '10%', ctaLabel: 'Hỏi nhà trường', note: 'Áp dụng từ con thứ hai', link: { kind: 'chat_oa' } },
      { title: 'Bộ đồ dùng học tập', label: 'Tặng khi nhập học', highlight: '1 bộ', ctaLabel: 'Đặt lịch', note: 'Mỗi học sinh mới nhận một bộ' },
    ],
    headerVariant: 'h2',
    actionVariant: 'icon-square',
    homeOrder: ['header', 'banner', 'actions', 'news', 'services', 'promotions', 'benefits', 'cta'],
    itemTitle: 'Chương trình học · Tham quan 0đ',
    promotionTitle: 'Ưu đãi nhập học',
    navigation: [
      { page: 'home', label: 'Trang chủ' }, { page: 'news', label: 'Tin tức' },
      { page: 'orders', label: 'Lịch hẹn' }, { page: 'account', label: 'Cá nhân' },
    ],
    benefits: [
      { title: 'Thăm trường', icon: 'calendar' },
      { title: 'Nộp hồ sơ', icon: 'clipboard' },
      { title: 'Nhận lớp', icon: 'star' },
    ],
    cta: {
      variant: 'banner', title: 'Cần hỏi học phí, tuyển sinh?', subtitle: 'Nhắn cấp học của con để nhà trường tư vấn.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
    newsTitle: 'Thông báo từ nhà trường',
    news: [
      {
        title: 'Đi thăm trường nên hỏi gì?', tag: 'Tuyển sinh', publishedAt: '2026-12-24',
        body: 'Ghi sẵn vài câu hỏi trước khi đến: lớp có bao nhiêu học sinh, giờ đón và trả trẻ, bữa trưa ở trường, cách giáo viên liên lạc với phụ huynh. Hỏi rõ học phí gồm những khoản nào và đóng theo tháng hay theo kỳ. Nếu con có thói quen hoặc sức khỏe cần lưu ý, hãy nói ngay trong buổi tham quan.',
      },
      {
        title: 'Một buổi tham quan có gì?', tag: 'Tham quan', publishedAt: '2026-12-24',
        body: 'Nhà trường đón bạn ở cổng, đưa đi xem lớp học, sân chơi và các phòng chức năng của cấp học đã chọn. Sau đó bạn ngồi trao đổi với nhà trường về chương trình học và hồ sơ nhập học. Bạn nên đến sớm 10 phút. Cần đổi giờ thì nhắn cho trường qua Zalo.',
      },
    ],
  },
];
