import { FEATURES } from '@saas/schema';
import { createElement } from 'react';
import { renderText as renderToStaticMarkup } from '../../../lib/i18n/testing';
import { useShop } from '../../../components/layout/Shell';
import { ZaloPreviewCard } from './ZaloPreviewCard';

jest.mock('../../../components/layout/Shell', () => ({ useShop: jest.fn() }));

function renderCard(role: 'OWNER' | 'STAFF') {
  jest.mocked(useShop).mockReturnValue({
    shop: { id: 'shop-id', appId: 'app-id', name: 'Cửa hàng thử', role },
    features: FEATURES,
    lockReasons: {},
    canEdit: role === 'OWNER',
    isManager: role === 'OWNER',
    userId: 'user-id',
    userEmail: 'chu@example.com',
    emailVerified: true,
    renameShop: jest.fn(),
  });
  return renderToStaticMarkup(createElement(ZaloPreviewCard, { runtimeUrl: 'http://localhost:5173' }));
}

describe('Thẻ Mở cho khách trên Zalo', () => {
  it('hướng dẫn OWNER tạo mã xem thử và cho biết nền tảng đăng ký với Zalo', () => {
    const card = renderCard('OWNER');

    expect(card).toContain('Bạn có thể tạo mã để xem thử bản nháp đã lưu.');
    expect(card).toContain('Tạo mã xem thử</button>');
    expect(card).toContain('Nền tảng đang hoàn tất đăng ký với Zalo.');
  });

  it('hướng STAFF đến chủ cửa hàng hoặc quản lý và ẩn nút tạo mã', () => {
    const card = renderCard('STAFF');

    expect(card).toContain('Chủ cửa hàng hoặc quản lý tạo được mã xem thử.');
    expect(card).not.toContain('Bạn có thể tạo mã');
    expect(card).not.toContain('<button');
    expect(card).toContain('Nền tảng đang hoàn tất đăng ký với Zalo.');
  });
});
