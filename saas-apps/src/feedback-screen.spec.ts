import { DEFAULT_FEEDBACK_TOPICS } from '@saas/schema';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { newDraft } from './feedback';
import { FeedbackClosed, FeedbackScreen } from './FeedbackScreens';

const nothing = () => undefined;
const screen = (blocked?: 'preview' | 'demo') =>
  renderToStaticMarkup(
    createElement(FeedbackScreen, {
      apiUrl: 'http://x', merchantId: 'mau-cho-nha-minh', blocked, draft: newDraft('ref'), onDraft: nothing, mineCount: 0,
      onMine: nothing, onHome: nothing, onPrivacy: nothing, onSent: nothing,
    }),
  );

describe('màn Phản ánh (S444)', () => {
  it('bản xem mẫu hiện ngay biểu mẫu với chủ đề mặc định, không chờ máy chủ', () => {
    const html = screen('demo');
    for (const t of DEFAULT_FEEDBACK_TOPICS) expect(html).toContain(`value="${t}"`);
    expect(html).not.toContain('Đang tải');
  });

  it('cửa hàng thật và bản xem thử vẫn hỏi máy chủ trước', () => {
    expect(screen()).toContain('Đang tải');
    expect(screen('preview')).toContain('Đang tải');
  });

  it('chưa bật nhận: câu báo hợp mọi nơi, nút nhắn chỉ có khi đã nối Zalo OA', () => {
    const closed = (onAsk?: () => void) => renderToStaticMarkup(createElement(FeedbackClosed, { onAsk, onHome: nothing }));
    expect(closed()).toContain('Hiện chưa nhận góp ý qua ứng dụng.');
    expect(closed()).not.toMatch(/Cơ quan|Đơn vị|Nhắn qua Zalo/);
    expect(closed(nothing)).toContain('Nhắn qua Zalo');
  });
});
