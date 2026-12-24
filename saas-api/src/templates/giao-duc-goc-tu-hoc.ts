import type { TemplateDef } from './catalog';

/** Mẫu Giáo dục: trung tâm dạy thêm (S440), ghép vào TEMPLATES ở catalog.ts. */
export const gocTuHoc: readonly TemplateDef[] = [
  {
    slug: 'goc-tu-hoc', name: 'Góc Tự Học', industry: 'Giáo dục',
    summary: 'Giới thiệu khóa học và học phí của trung tâm, nhận đặt học thử và tư vấn qua Zalo.',
    color: '#0f7a4f', background: '#eef8f2', tagline: 'Học thử trước, đăng ký sau', search: 'Tìm khóa học',
    // Khóa học là dịch vụ đặt lịch, không qua giỏ hàng: giỏ sẽ hỏi địa chỉ giao. Giá là học phí cả khóa, thời lượng là một buổi học thử.
    sells: 'services', categories: [],
    items: [
      { title: 'Toán 9 · 12 buổi', price: 1200000, originalPrice: 1500000, durationMin: 90 },
      { title: 'Tiếng Anh · 24 buổi', price: 2400000, originalPrice: 2800000, durationMin: 90 },
      { title: 'Ngữ văn 9 · 12 buổi', price: 1100000, originalPrice: 1300000, durationMin: 90 },
      { title: 'Hóa học 10 · 12 buổi', price: 1200000, originalPrice: 1400000, durationMin: 90 },
      { title: 'Lập trình · 16 buổi', price: 1900000, originalPrice: 2300000, durationMin: 120 },
      { title: 'Vẽ màu nước · 8 buổi', price: 900000, originalPrice: 1100000, durationMin: 120 },
    ],
    actions: [
      ['Đặt học thử', 'calendar', 'services'],
      ['Ưu đãi', 'percent', 'promotions'],
      ['Lịch đã đặt', 'clipboard', 'orders'],
      ['Nhắn tư vấn', 'message', 'chat_oa'],
    ],
    banner: 'Học thử một buổi, chọn lớp hợp mình',
    moreBanners: ['Sáu khóa học, một góc quen', 'Bài nào khó, mang đến lớp'],
    promotions: [
      { title: 'Buổi học thử', label: 'Buổi đầu tiên', highlight: '0đ', ctaLabel: 'Chọn khóa học', note: 'Chọn khóa và giờ bạn rảnh' },
      { title: 'Rủ bạn cùng học', label: 'Giảm học phí', highlight: '10%', ctaLabel: 'Hỏi ưu đãi', note: 'Khi hai bạn đăng ký cùng một khóa', link: { kind: 'chat_oa' } },
    ],
    homeOrder: ['header', 'banner', 'actions', 'services', 'promotions', 'news', 'cta'],
    itemTitle: 'Khóa học · Đặt để học thử',
    promotionTitle: 'Ưu đãi học phí',
    navigation: [
      { page: 'home', label: 'Trang chủ' }, { page: 'services', label: 'Khóa học' },
      { page: 'orders', label: 'Lịch hẹn' }, { page: 'account', label: 'Cá nhân' },
    ],
    newsTitle: 'Mẹo tự học',
    news: [
      {
        title: 'Lập lịch tự học trong tuần', tag: 'Thói quen học', publishedAt: '2026-12-24',
        body: 'Chọn trước ba đến bốn buổi trong tuần và ghi rõ mỗi buổi học môn gì. Mỗi buổi nên có một việc cụ thể, ví dụ làm năm bài tập hoặc đọc xong một bài văn. Cuối tuần xem lại việc nào chưa xong để chuyển sang tuần sau.',
      },
      {
        title: 'Ghi nhớ bài bằng thẻ màu', tag: 'Cách ghi nhớ', publishedAt: '2026-12-24',
        body: 'Viết mỗi công thức hoặc từ mới lên một tờ giấy nhớ, mỗi môn dùng một màu. Dán ở nơi bạn hay nhìn thấy và tự đọc lại trước khi lật xem đáp án. Tờ nào đã thuộc thì gỡ ra, tờ nào hay quên thì giữ lại.',
      },
    ],
    cta: {
      variant: 'banner',
      title: 'Chưa biết chọn khóa nào?', subtitle: 'Nhắn lớp và môn cần học để được tư vấn.',
      buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' },
    },
  },
];
