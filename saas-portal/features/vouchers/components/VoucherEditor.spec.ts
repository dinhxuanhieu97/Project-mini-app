import type { ManageVoucher } from '@saas/schema';
import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { VoucherEditor } from './VoucherEditor';

const mockShop = { canEdit: false, isManager: true, features: { vouchers: true } };
jest.mock('../../../components/layout/Shell', () => ({
  FeatureOff: () => null,
  useShop: () => mockShop,
}));
jest.mock('./VoucherPreview', () => ({ VoucherPreview: () => null, ShopTicket: () => null, useShopTheme: () => undefined }));

const voucher: ManageVoucher = {
  id: 'v1', code: 'LAN20', name: '', type: 'percent', value: 20, maxDiscount: null, minSubtotal: 0,
  startsAt: '2026-12-01T01:00:00Z', endsAt: '2027-01-10T17:00:00Z', totalLimit: null,
  perCustomerLimit: 1, listed: true, style: 'stub', status: 'running', used: 0, saved: 0, locked: false,
};

const render = (status: ManageVoucher['status'] = 'running') => renderText(createElement(VoucherEditor, {
  merchantId: 'shop-test',
  appId: null,
  voucher: { ...voucher, status },
  onDone: jest.fn(),
  onBack: jest.fn(),
}));

beforeEach(() => {
  mockShop.isManager = true;
  mockShop.canEdit = false;
  mockShop.features.vouchers = true;
});

it('cho quản lý dừng mã khi gói hết hạn và khóa các ô sửa', () => {
  const html = render();
  expect(html).toContain('>Dừng mã</button>');
  expect(html).not.toContain('>Lưu thay đổi</button>');
  expect(html).toMatch(/<input[^>]*id="vc-code"[^>]*disabled=""/);
});

it('nhân viên chỉ xem mã đang chạy', () => {
  mockShop.isManager = false;
  expect(render()).not.toContain('>Dừng mã</button>');
});

it('mã đã dừng chỉ xem kể cả khi gói còn hạn', () => {
  mockShop.canEdit = true;
  const html = render('stopped');
  expect(html).not.toContain('>Dừng mã</button>');
  expect(html).not.toContain('>Lưu thay đổi</button>');
});

it('quản lý được sửa và dừng mã đang chạy khi gói còn hạn', () => {
  mockShop.canEdit = true;
  const html = render();
  expect(html).toContain('>Dừng mã</button>');
  expect(html).toContain('>Lưu thay đổi</button>');
});
