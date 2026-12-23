import type { CustomerSummary } from '@saas/schema';
import { DEFAULT_FILTER, addTag, daysAgo, emptyCustomers, exportLabel, historyNote, initial, listQuery, nextSort, readFilter, shareText, shortVnd, showPhone, trendText, visitDay, visitText } from './customers';
import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';

const t = translator('vi', 'customers');
const f = createFormat('vi');

const NOW = Date.parse('2026-12-22T03:00:00Z'); // 10:00 ngày 22/12 ở Việt Nam

describe('daysAgo: tính theo ngày Việt Nam', () => {
  it.each([
    ['2026-12-21T17:30:00Z', 'Hôm nay'],
    ['2026-12-21T16:30:00Z', 'Hôm qua'],
    ['2026-12-19T10:00:00Z', '3 ngày trước'],
    ['2026-11-20T10:00:00Z', '1 tháng trước'],
    ['2026-06-20T10:00:00Z', '6 tháng trước'],
    ['2024-12-01T10:00:00Z', '2 năm trước'],
  ])('%s → %s', (iso, text) => expect(daysAgo(iso, t, NOW)).toBe(text));
  it('chưa có lần nào', () => expect(daysAgo(null, t, NOW)).toBe('Chưa có'));
});

describe('chữ trên màn', () => {
  it('ngày theo ngôn ngữ, tính theo giờ Việt Nam (S413)', () => {
    const day = (l: 'vi' | 'en' | 'zh-CN') => visitDay('2026-12-05T17:30:00Z', createFormat(l));
    expect([day('vi'), day('en'), day('zh-CN')]).toEqual(['06/12/2026', '06/12/2026', '2026/12/6']);
  });

  it('số điện thoại tách nhóm; khách chưa có số', () => {
    expect(showPhone('0901234567', t)).toBe('0901 234 567');
    expect(showPhone(null, t)).toBe('Chưa có số điện thoại');
  });

  it('số lần đã hoàn thành chỉ nêu loại có thật', () => {
    const v = (orderCount: number, bookingCount: number) => visitText({ orderCount, bookingCount } as CustomerSummary, t);
    expect([v(5, 3), v(5, 0), v(0, 3), v(0, 0)]).toEqual(['5 đơn · 3 lịch', '5 đơn', '3 lịch', 'Chưa hoàn thành']);
  });

  it('rỗng: phân biệt chưa có khách, tìm không thấy và mục trống', () => {
    expect(emptyCustomers('all', '', t)).toContain('Chưa có khách');
    expect(emptyCustomers('regular', 'lan', t)).toContain('“lan”');
    expect(emptyCustomers('lapsed', '', t)).toContain('60 ngày');
  });

  it('nút tải nói rõ tải bao nhiêu khách', () => {
    expect(exportLabel(12, t)).toBe('Tải 12 khách ra Excel');
  });

  it('báo khi chỉ hiện phần mới nhất của lịch sử', () => {
    expect(historyNote(50, 50, 'orders', t)).toBeNull();
    expect(historyNote(50, 73, 'orders', t)).toBe('Đang hiện 50 đơn mới nhất trong tổng số 73.');
  });
});

describe('bộ lọc trên địa chỉ trang', () => {
  it('ghi rồi đọc lại như cũ, giá trị lạ về mặc định', () => {
    expect(listQuery(DEFAULT_FILTER)).toBe('');
    const filter = { tab: 'lapsed', q: 'Lan & Bình', sort: 'spent', dir: 'asc', page: 3, size: 50 } as const;
    expect(readFilter(listQuery(filter))).toEqual(filter);
    expect(readFilter('?muc=vip&sap=name.up&trang=-2&dong=7')).toEqual(DEFAULT_FILTER);
  });

  it('bấm tiêu đề cột: cột mới từ lớn tới nhỏ, bấm lại thì đảo', () => {
    expect(nextSort(DEFAULT_FILTER, 'spent')).toEqual({ sort: 'spent', dir: 'desc' });
    expect(nextSort({ sort: 'spent', dir: 'desc' }, 'spent')).toEqual({ sort: 'spent', dir: 'asc' });
    expect(nextSort({ sort: 'spent', dir: 'asc' }, 'spent')).toEqual({ sort: 'spent', dir: 'desc' });
  });
});

describe('số liệu tổng quan', () => {
  it('tiền rút gọn', () => expect([0, 900, 950_000, 999_600, 1_250_000, 37_814_000, 1_000_000_000].map((n) => shortVnd(n, t, f))).toEqual(['0đ', '900đ', '950k', '1 tr', '1,3 tr', '38 tr', '1 tỷ']));
  it('tiền rút gọn theo cách đếm của tiếng Anh và tiếng Trung (S424)', () => {
    const short = (l: 'en' | 'zh-CN', ns: number[]) => ns.map((n) => shortVnd(n, translator(l, 'customers'), createFormat(l)));
    expect(short('en', [950_000, 1_250_000, 1_200_000_000])).toEqual(['950k', '1.3M', '1.2B']);
    expect(short('zh-CN', [0, 9_500, 10_000, 950_000, 1_250_000, 37_814_000, 99_996_000, 120_000_000, 1_200_000_000])).toEqual(['0đ', '9,500đ', '1万', '95万', '125万', '3,781万', '1亿', '1.2亿', '12亿']);
  });
  it('so với 30 ngày trước, không chia cho 0', () => {
    expect(trendText(120, 100, t, f)).toEqual({ text: 'Tăng 20% so với 30 ngày trước đó', tone: 'up' });
    expect(trendText(50, 100, t, f).text).toBe('Giảm 50% so với 30 ngày trước đó');
    expect(trendText(100, 100, t, f).tone).toBe('flat');
    expect(trendText(5, 0, t, f).text).toContain('chưa có doanh thu');
    expect(trendText(0, 0, t, f).text).toContain('Chưa có đơn');
  });
  it('phần trăm và chữ cái đại diện', () => {
    expect([shareText(51, 66, t), shareText(1, 900, t), shareText(0, 5, t), shareText(0, 0, t)]).toEqual(['77%', 'dưới 1%', '', '']);
    expect([initial('Trần Minh Ánh'), initial(' lan ')]).toEqual(['Á', 'L']);
  });
});

describe('addTag', () => {
  it('thêm nhãn đã dọn khoảng trắng', () => expect(addTag(['A'], '  Khách   quen ', t)).toEqual({ tags: ['A', 'Khách quen'] }));
  it('nhãn đã có, trống, quá dài hoặc quá 10 nhãn thì báo cách sửa', () => {
    expect(addTag(['Khách quen'], 'khách quen', t)).toEqual({ error: 'Khách này đã có nhãn “Khách quen”.' });
    expect(addTag([], '  ', t)).toEqual({ error: 'Nhập tên nhãn, ví dụ: Khách quen.' });
    expect(addTag([], 'a'.repeat(31), t)).toEqual({ error: 'Nhãn tối đa 30 ký tự. Rút ngắn rồi thêm lại.' });
    expect(addTag(Array.from({ length: 10 }, (_, i) => `n${i}`), 'x', t)).toEqual({ error: 'Mỗi khách tối đa 10 nhãn. Bỏ bớt một nhãn rồi thêm lại.' });
  });
});
