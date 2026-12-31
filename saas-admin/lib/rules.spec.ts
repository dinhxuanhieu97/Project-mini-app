import { PLATFORM_PERMISSIONS } from '@saas/schema';
import { confirmation, menuFor } from './rules';
it('phân quyền menu, không có mục tương lai', () => {
  expect(menuFor(['money.read']).map((n) => n.href)).toEqual(['/payments/review', '/invoices']);
  expect(menuFor(['money.read', 'staff.manage', 'audit.read'])).toHaveLength(4);
});
it('chỉ Own thấy tài khoản nhận tiền và bán hàng & liên hệ', () => {
  expect(menuFor(PLATFORM_PERMISSIONS.SUPER).map((n) => n.href)).toContain('/bank-accounts');
  expect(menuFor(PLATFORM_PERMISSIONS.ADMIN).map((n) => n.href)).not.toContain('/bank-accounts');
  expect(menuFor(PLATFORM_PERMISSIONS.SUPER).map((n) => n.href)).toContain('/sales-settings');
  expect(menuFor(PLATFORM_PERMISSIONS.ADMIN).map((n) => n.href)).not.toContain('/sales-settings');
});
it('BR-A04 ba mức và ngoại lệ hóa đơn', () => {
  expect(confirmation(1, true)).toEqual(['reason']);
  expect(confirmation(2, true, 'issue')).toEqual(['password']);
  expect(confirmation(2, true)).toEqual(['reason', 'password']);
  expect(confirmation(3, false)).toEqual(['reason', 'password']);
  expect(confirmation(3, true)).toEqual(['reason', 'password', 'otp']);
});
it('A2 menu tổng quan và khách hàng độc lập', () => {
  expect(menuFor(['overview.read','customers.read']).map(n=>n.href)).toEqual(['/', '/users','/shops','/miniapps']);
  expect(menuFor(['overview.read']).map(n=>n.href)).toEqual(['/']);
});
