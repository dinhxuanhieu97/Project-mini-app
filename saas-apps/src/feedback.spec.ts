import { parseRefs, rememberOrder } from './cart';
import {
  IMAGE_NOT_IMAGE, IMAGE_TOO_BIG, UNAVAILABLE, checkFeedback, checkImage, feedbackImageUrl, feedbackKey, issuesToErrors, loadFeedback, loadFeedbackSettings,
  newDraft, scaledSize, submitFeedback, toInput, uploadFeedbackImage,
} from './feedback';

const REF = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const reply = (status: number, body: unknown) => (async () => ({ ok: status < 300, status, json: async () => body })) as unknown as typeof fetch;
const offline = (async () => Promise.reject(new Error('net'))) as unknown as typeof fetch;
const receipt = { code: 'PA-ABC123', topic: 'Góp ý', content: 'Đèn đường hỏng', imageIds: [], status: 'new', reply: null, createdAt: '2026-12-21T01:00:00.000Z', repliedAt: null };
const filled = { ...newDraft(REF), topic: 'Góp ý', content: 'Đèn đường hỏng', name: 'Nguyễn An', phone: '0912345678', consent: true };

describe('phản ánh: lưu trên máy', () => {
  it('khóa riêng cho từng cơ quan, mã gửi mới nhất lên đầu, không trùng, tối đa 20', () => {
    expect(feedbackKey('m1')).toBe('saas.feedback.m1');
    let refs: string[] = [];
    for (let i = 0; i < 25; i++) refs = rememberOrder(refs, `r${i}`);
    refs = rememberOrder(refs, 'r20');
    expect(refs[0]).toBe('r20');
    expect(refs).toHaveLength(20);
    expect(new Set(refs).size).toBe(20);
    expect(parseRefs(JSON.stringify(refs))).toEqual(refs);
    expect(parseRefs('{hỏng')).toEqual([]);
  });

  it('bản soạn mới giữ họ tên và số điện thoại đã nhập, bỏ nội dung, ảnh và đồng ý', () => {
    const next = newDraft('new-ref', filled);
    expect(next).toEqual({ clientRef: 'new-ref', topic: '', content: '', images: [], name: 'Nguyễn An', phone: '0912345678', consent: false });
  });
});

describe('phản ánh: kiểm nhập', () => {
  it('bản trống báo đúng từng ô', () => {
    expect(Object.keys(checkFeedback(newDraft(REF), ['Góp ý'])).sort()).toEqual(['consent', 'content', 'name', 'phone', 'topic']);
  });

  it('đủ thông tin thì không lỗi; sai một ô chỉ báo ô đó', () => {
    expect(checkFeedback(filled, ['Góp ý'])).toEqual({});
    expect(checkFeedback({ ...filled, phone: '12345' }, ['Góp ý'])).toEqual({ phone: expect.stringContaining('10 số') });
    expect(checkFeedback({ ...filled, consent: false }, ['Góp ý'])).toEqual({ consent: expect.stringContaining('chính sách') });
    expect(checkFeedback({ ...filled, content: '   ' }, ['Góp ý'])).toEqual({ content: 'Nhập nội dung phản ánh' });
    expect(checkFeedback({ ...filled, content: 'x'.repeat(2001) }, ['Góp ý'])).toEqual({ content: expect.stringContaining('2.000') });
  });

  it('chủ đề không còn trong danh sách cơ quan đặt thì báo ở ô chủ đề', () => {
    expect(checkFeedback(filled, ['Khác'])).toEqual({ topic: 'Chọn chủ đề trong danh sách' });
  });

  it('gửi mã ảnh, không gửi ảnh xem trước trên máy', () => {
    expect(toInput({ ...filled, images: [{ id: 'a', url: 'blob:1' }] })).toEqual({
      clientRef: REF, topic: 'Góp ý', content: 'Đèn đường hỏng', imageIds: ['a'], customer: { name: 'Nguyễn An', phone: '0912345678' }, consent: true,
    });
  });

  it('lỗi máy chủ theo đường dẫn về đúng ô', () => {
    expect(issuesToErrors([{ path: ['customer', 'phone'], message: 'Sai số' }, { path: ['imageIds'], message: 'Ảnh hỏng' }, { path: ['lạ'], message: 'x' }])).toEqual({ phone: 'Sai số', images: 'Ảnh hỏng' });
  });

  it('ảnh: tối đa 3, chỉ JPG/PNG/WebP, tối đa 3 MB', () => {
    expect(checkImage({ type: 'image/jpeg', size: 1000 }, 0)).toBeUndefined();
    expect(checkImage({ type: 'image/jpeg', size: 1000 }, 3)).toContain('tối đa 3 ảnh');
    expect(checkImage({ type: 'application/pdf', size: 1000 }, 0)).toBe(IMAGE_NOT_IMAGE);
    expect(checkImage({ type: 'image/png', size: 3 * 1024 * 1024 + 1 }, 0)).toBe(IMAGE_TOO_BIG);
  });

  it('thu nhỏ ảnh giữ tỉ lệ, ảnh nhỏ giữ nguyên', () => {
    expect(scaledSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(scaledSize(1200, 3600)).toEqual({ width: 533, height: 1600 });
    expect(scaledSize(1600, 900)).toBeNull();
  });
});

describe('phản ánh: gọi máy chủ', () => {
  it('cài đặt: đọc được, cửa hàng chưa mở thì coi như chưa nhận, lỗi mạng thì cho thử lại', async () => {
    expect(await loadFeedbackSettings('http://x', 'm', reply(200, { enabled: true, topics: ['Góp ý'] }))).toEqual({ ok: true, settings: { enabled: true, topics: ['Góp ý'] } });
    expect(await loadFeedbackSettings('http://x', 'm', reply(404, {}))).toEqual({ ok: false, reason: 'closed' });
    expect(await loadFeedbackSettings('http://x', 'm', reply(200, { enabled: 'x' }))).toEqual({ ok: false, reason: 'error' });
    expect(await loadFeedbackSettings('http://x', 'm', offline)).toEqual({ ok: false, reason: 'error' });
  });

  it('gửi thành công trả mã PA và trạng thái', async () => {
    expect(await submitFeedback('http://x/', 'm', filled, reply(201, receipt))).toEqual({ ok: true, receipt });
  });

  it('cơ quan tắt nhận, gửi quá nhiều, sai ô, lỗi mạng: báo đúng và giữ bản soạn', async () => {
    expect(await submitFeedback('http://x', 'm', filled, reply(409, { code: 'FEEDBACK_UNAVAILABLE', message: 'x' }))).toEqual({ ok: false, message: UNAVAILABLE, errors: {}, closed: true });
    expect(await submitFeedback('http://x', 'm', filled, reply(429, { code: 'TOO_MANY_FEEDBACK', message: 'Bạn đã gửi quá nhiều yêu cầu.' }))).toEqual({ ok: false, message: 'Bạn đã gửi quá nhiều yêu cầu.', errors: {}, closed: false });
    expect(await submitFeedback('http://x', 'm', filled, reply(400, { message: 'Chọn chủ đề trong danh sách', issues: [{ path: ['topic'], message: 'Chủ đề này không còn trong danh sách' }] }))).toEqual({
      ok: false, message: 'Chọn chủ đề trong danh sách', errors: { topic: 'Chủ đề này không còn trong danh sách' }, closed: false,
    });
    for (const f of [reply(500, { message: 'stack' }), reply(201, {}), offline]) {
      const r = await submitFeedback('http://x', 'm', filled, f);
      expect(r).toMatchObject({ ok: false, closed: false, errors: {} });
      expect(!r.ok && r.message).toContain('không bị gửi trùng');
    }
  });

  it('tải ảnh: nhận mã ảnh; ảnh quá cỡ, không phải ảnh, kho đầy, lỗi mạng báo rõ', async () => {
    const img = new Blob(['x'], { type: 'image/jpeg' });
    expect(await uploadFeedbackImage('http://x', 'm', img, reply(201, { id: 'img-1', contentType: 'image/jpeg', size: 1 }))).toEqual({ ok: true, id: 'img-1' });
    expect(await uploadFeedbackImage('http://x', 'm', img, reply(413, { code: 'FILE_TOO_LARGE', message: 'Ảnh quá lớn' }))).toEqual({ ok: false, message: IMAGE_TOO_BIG });
    expect(await uploadFeedbackImage('http://x', 'm', img, reply(400, { message: 'Chỉ nhận ảnh JPEG, PNG hoặc WebP' }))).toEqual({ ok: false, message: IMAGE_NOT_IMAGE });
    expect(await uploadFeedbackImage('http://x', 'm', img, reply(413, { code: 'QUOTA_EXCEEDED', message: 'Kho ảnh đã đầy. Bạn vẫn có thể gửi phản ánh không kèm ảnh.' }))).toMatchObject({ ok: false, message: expect.stringContaining('không kèm ảnh') });
    expect(await uploadFeedbackImage('http://x', 'm', img, reply(409, { code: 'FEEDBACK_UNAVAILABLE', message: 'x' }))).toEqual({ ok: false, message: UNAVAILABLE, closed: true });
    expect(await uploadFeedbackImage('http://x', 'm', img, offline)).toMatchObject({ ok: false, message: expect.stringContaining('Kiểm tra mạng') });
  });

  it('xem lại: phiếu mất thì bỏ qua, lỗi thì báo để thử lại', async () => {
    expect(await loadFeedback('http://x', 'm', REF, reply(200, receipt))).toEqual({ ok: true, receipt });
    expect(await loadFeedback('http://x', 'm', REF, reply(404, {}))).toEqual({ ok: false, reason: 'gone' });
    expect(await loadFeedback('http://x', 'm', REF, reply(503, {}))).toEqual({ ok: false, reason: 'error' });
    expect(await loadFeedback('http://x', 'm', REF, offline)).toEqual({ ok: false, reason: 'error' });
  });

  it('ảnh của phiếu đọc qua mã gửi, có mã cơ quan', () => {
    expect(feedbackImageUrl('http://x/', 'm 1', REF, 'img')).toBe(`http://x/v1/public/feedback/${REF}/images/img?merchantId=m%201`);
  });
});
