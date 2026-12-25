import { newArrival, parseRecipients, presetFor, tabTitle, feedChanged, onFeedChanged, showSavedMask } from './alerts';

const summary = (id: string, status = 'new') => ({ newCount: 1, latest: { id, code: 'DH-1', total: 1, status } });

describe('báo đơn mới', () => {
  it('lần đầu chỉ ghi nhớ; đơn mới hơn mới báo', () => {
    expect(newArrival(undefined, summary('b')).arrived).toBeUndefined();
    expect(newArrival('', summary('a')).arrived?.id).toBe('a');
    expect(newArrival('b', summary('b')).arrived).toBeUndefined();
    expect(newArrival('b', summary('c')).arrived?.id).toBe('c');
    expect(newArrival('b', summary('c', 'confirmed')).arrived).toBeUndefined();
    expect(newArrival('c', summary('b'))).toEqual({ seen: 'c' });
    expect(newArrival(undefined, { newCount: 0 })).toEqual({ seen: '' });
  });

  it('tiêu đề thẻ trình duyệt', () => {
    expect(tabTitle(0)).toBe('Mini App Portal');
    expect(tabTitle(3)).toBe('(3) Mini App Portal');
  });

  it('giữ cấu hình tùy chỉnh khi máy chủ quen dùng cổng khác preset', () => {
    expect(presetFor('smtp.gmail.com', 587)).toBe('custom');
  });

  it('tách email và nhận ra máy chủ quen', () => {
    expect(parseRecipients('a@x.vn, b@x.vn;\n\nA@x.vn')).toEqual(['a@x.vn', 'b@x.vn']);
    expect(presetFor('smtp.gmail.com', 465)).toBe('gmail');
    expect(presetFor('mail.shop.vn', 587)).toBe('custom');
  });
});

describe('số đếm ở menu hỏi lại ngay sau khi đổi trạng thái (S347)', () => {
  it('chỉ đánh thức đúng nguồn, và thôi nghe khi đã hủy', () => {
    const feedback = jest.fn();
    const orders = jest.fn();
    const stopFeedback = onFeedChanged('/feedback/summary', feedback);
    const stopOrders = onFeedChanged('/orders/summary', orders);
    feedChanged('/feedback/summary');
    expect(feedback).toHaveBeenCalledTimes(1);
    expect(orders).not.toHaveBeenCalled();
    stopFeedback();
    feedChanged('/feedback/summary');
    expect(feedback).toHaveBeenCalledTimes(1);
    stopOrders();
  });
});

describe('dấu *********** ở form email (S475)', () => {
  it('hiện khi đã có cấu hình và form chưa sửa, kể cả vừa tải trang', () => {
    expect(showSavedMask({}, false, undefined)).toBe(true);
  });
  it('tắt khi chưa lưu lần nào, đang sửa, lưu lỗi hoặc gửi thư lỗi', () => {
    expect(showSavedMask(null, false, undefined)).toBe(false);
    expect(showSavedMask({}, true, undefined)).toBe(false);
    expect(showSavedMask({}, false, new Error('sai mật khẩu'))).toBe(false);
    expect(showSavedMask({ lastError: 'Invalid login' }, false, undefined)).toBe(false);
  });
});
