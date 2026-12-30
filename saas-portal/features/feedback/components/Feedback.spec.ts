import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { Feedback } from './Feedback';

jest.mock('../../../components/layout/Shell', () => ({
  useShop: () => ({ shop: { id: 'shop-id', role: 'OWNER' }, features: { feedback: true } }),
  FeatureOff: () => null,
}));
const mockUsePagedList = jest.fn();
jest.mock('../../../lib/usePagedList', () => ({ usePagedList: () => mockUsePagedList() }));

it('lỗi tải phản ánh lần đầu thì giữ một khung lỗi và cho thử lại', () => {
  mockUsePagedList.mockReturnValue({ error: new Error() });
  const html = renderText(createElement(Feedback));
  expect(html.match(/role="alert"/g)).toHaveLength(1);
  expect(html).toContain('>Thử lại</button>');
  expect(html).not.toContain('alert--timed');
});

it('đã có trang phản ánh thì chỉ hiện lỗi tự tắt khi tải lại thất bại', () => {
  mockUsePagedList.mockReturnValue({ error: new Error(), data: { page: 1, size: 20, total: 0, items: [] } });
  const html = renderText(createElement(Feedback));
  expect(html.match(/role="alert"/g)).toHaveLength(1);
  expect(html).not.toContain('>Thử lại</button>');
  expect(html).toContain('alert--timed');
});
