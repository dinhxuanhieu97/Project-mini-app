import { FEEDBACK_STATUSES, FeedbackSettings } from '@saas/schema';
import { translator } from '../../../lib/i18n/messages';
import { MAX_TOPICS, STATUS_FILTERS, canHandle, checkSettings, emptyFeedback, feedbackActions, filterLabel, formatPhone, replyError, settingsInput } from './feedback';

const t = translator('vi', 'feedback');

describe('trang Phản ánh', () => {
  it('nút theo trạng thái: mới có đủ ba việc, đang xử lý còn hai, trạng thái cuối chỉ sửa nội dung', () => {
    expect(feedbackActions('new', t).map((a) => a.label)).toEqual(['Đang xử lý', 'Trả lời', 'Không xử lý']);
    expect(feedbackActions('in_progress', t).map((a) => a.label)).toEqual(['Trả lời', 'Không xử lý']);
    expect(feedbackActions('answered', t)).toEqual([{ kind: 'reply', next: 'answered', label: 'Sửa câu trả lời' }]);
    expect(feedbackActions('rejected', t)).toEqual([{ kind: 'reply', next: 'rejected', label: 'Sửa lý do' }]);
  });

  it('trả lời và không xử lý đều bắt buộc có nội dung, tối đa 2.000 ký tự', () => {
    expect(replyError('  ', 'answered', t)).toBe('Nhập nội dung trả lời');
    expect(replyError('', 'rejected', t)).toBe('Nhập lý do không xử lý');
    expect(replyError('x'.repeat(2001), 'answered', t)).toContain('2.000');
    expect(replyError('Đã sửa đèn', 'answered', t)).toBeUndefined();
  });

  it('nhân viên chỉ xem, chủ và quản lý xử lý được', () => {
    expect(canHandle('STAFF')).toBe(false);
    expect(canHandle('ADMIN')).toBe(true);
    expect(canHandle('OWNER')).toBe(true);
  });

  it('bộ lọc có Tất cả và đủ bốn trạng thái, câu rỗng nói đúng mục', () => {
    expect(STATUS_FILTERS.map((s) => filterLabel(s, t))).toEqual(['Tất cả', 'Mới', 'Đang xử lý', 'Đã trả lời', 'Không xử lý']);
    expect(STATUS_FILTERS).toHaveLength(FEEDBACK_STATUSES.length + 1);
    expect(emptyFeedback('answered', t)).toContain('Đã trả lời');
    expect(emptyFeedback('', t)).toContain('Chưa có phản ánh');
  });

  it('cài đặt: bỏ dòng trống, báo đúng dòng trùng hoặc quá dài, cần ít nhất một chủ đề', () => {
    expect(settingsInput(true, [' Góp ý ', '', 'Khác'])).toEqual({ enabled: true, topics: ['Góp ý', 'Khác'] });
    expect(checkSettings(['Góp ý', 'Khác'], t)).toEqual({ rows: {} });
    expect(checkSettings(['Góp ý', 'Góp ý '], t)).toEqual({ rows: { 1: 'Chủ đề này đã có ở trên' } });
    expect(checkSettings(['x'.repeat(81)], t)).toEqual({ rows: { 0: 'Chủ đề tối đa 80 ký tự' } });
    expect(checkSettings(['', ' '], t)).toEqual({ list: 'Nhập ít nhất một chủ đề', rows: {} });
  });

  it('luật chủ đề ở Portal khớp với máy chủ', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `Chủ đề ${i}`);
    for (const topics of [[], ['Góp ý'], ['a', 'a'], ['x'.repeat(80)], ['x'.repeat(81)], many(MAX_TOPICS), many(MAX_TOPICS + 1)]) {
      const { list, rows } = checkSettings(topics, t);
      expect([topics.length, !list && !Object.keys(rows).length]).toEqual([topics.length, FeedbackSettings.safeParse(settingsInput(true, topics)).success]);
    }
  });

  it('số điện thoại tách nhóm để dễ đọc', () => {
    expect(formatPhone('0912345678')).toBe('0912 345 678');
    expect(formatPhone('12')).toBe('12');
  });
});
