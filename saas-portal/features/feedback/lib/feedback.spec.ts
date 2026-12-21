import { FEEDBACK_STATUSES } from '@saas/schema';
import { STATUS_FILTERS, canHandle, checkSettings, emptyFeedback, feedbackActions, formatPhone, replyError, settingsInput } from './feedback';

describe('trang Phản ánh', () => {
  it('nút theo trạng thái: mới có đủ ba việc, đang xử lý còn hai, trạng thái cuối chỉ sửa nội dung', () => {
    expect(feedbackActions('new').map((a) => a.label)).toEqual(['Đang xử lý', 'Trả lời', 'Không xử lý']);
    expect(feedbackActions('in_progress').map((a) => a.label)).toEqual(['Trả lời', 'Không xử lý']);
    expect(feedbackActions('answered')).toEqual([{ kind: 'reply', next: 'answered', label: 'Sửa câu trả lời' }]);
    expect(feedbackActions('rejected')).toEqual([{ kind: 'reply', next: 'rejected', label: 'Sửa lý do' }]);
  });

  it('trả lời và không xử lý đều bắt buộc có nội dung, tối đa 2.000 ký tự', () => {
    expect(replyError('  ', 'answered')).toBe('Nhập nội dung trả lời');
    expect(replyError('', 'rejected')).toBe('Nhập lý do không xử lý');
    expect(replyError('x'.repeat(2001), 'answered')).toContain('2.000');
    expect(replyError('Đã sửa đèn', 'answered')).toBeUndefined();
  });

  it('nhân viên chỉ xem, chủ và quản lý xử lý được', () => {
    expect(canHandle('STAFF')).toBe(false);
    expect(canHandle('ADMIN')).toBe(true);
    expect(canHandle('OWNER')).toBe(true);
  });

  it('bộ lọc có Tất cả và đủ bốn trạng thái, câu rỗng nói đúng mục', () => {
    expect(STATUS_FILTERS.map((f) => f.label)).toEqual(['Tất cả', 'Mới', 'Đang xử lý', 'Đã trả lời', 'Không xử lý']);
    expect(STATUS_FILTERS).toHaveLength(FEEDBACK_STATUSES.length + 1);
    expect(emptyFeedback('answered')).toContain('Đã trả lời');
    expect(emptyFeedback('')).toContain('Chưa có phản ánh');
  });

  it('cài đặt: bỏ dòng trống, báo đúng dòng trùng hoặc quá dài, cần ít nhất một chủ đề', () => {
    expect(settingsInput(true, [' Góp ý ', '', 'Khác'])).toEqual({ enabled: true, topics: ['Góp ý', 'Khác'] });
    expect(checkSettings(true, ['Góp ý', 'Khác'])).toEqual({ rows: {} });
    expect(checkSettings(true, ['Góp ý', 'Góp ý '])).toEqual({ rows: { 1: 'Chủ đề này đã có ở trên' } });
    expect(checkSettings(true, ['x'.repeat(81)])).toEqual({ rows: { 0: 'Chủ đề tối đa 80 ký tự' } });
    expect(checkSettings(false, ['', ' '])).toEqual({ list: 'Nhập ít nhất một chủ đề', rows: {} });
  });

  it('số điện thoại tách nhóm để dễ đọc', () => {
    expect(formatPhone('0912345678')).toBe('0912 345 678');
    expect(formatPhone('12')).toBe('12');
  });
});
