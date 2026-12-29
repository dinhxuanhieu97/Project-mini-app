import { confirmation, menuFor } from './rules';
it('phân quyền menu, không có mục tương lai', () => {
  expect(menuFor(['money.read']).map((n) => n.href)).toEqual(['/payments/review', '/invoices']);
  expect(menuFor(['money.read', 'staff.manage', 'audit.read'])).toHaveLength(4);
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
