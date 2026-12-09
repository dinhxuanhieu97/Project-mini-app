import { canChangeRole, canRemove, invitableRoles, type Member } from './members';

const m = (userId: string, role: Member['role']): Member => ({ userId, role, name: userId, email: `${userId}@x.vn`, twoFactorEnabled: false, joinedAt: '' });

describe('quyền thành viên (khớp API)', () => {
  it('vai trò được mời', () => {
    expect(invitableRoles('OWNER')).toEqual(['STAFF', 'ADMIN', 'OWNER']);
    expect(invitableRoles('ADMIN')).toEqual(['STAFF']);
    expect(invitableRoles('STAFF')).toEqual([]);
  });

  it('gỡ: OWNER gỡ mọi người, ADMIN gỡ STAFF, tự rời; không gỡ OWNER cuối cùng', () => {
    const list = [m('o', 'OWNER'), m('a', 'ADMIN'), m('s', 'STAFF')];
    expect(canRemove({ userId: 'o', role: 'OWNER' }, list[1]!, list)).toBe(true);
    expect(canRemove({ userId: 'o', role: 'OWNER' }, list[0]!, list)).toBe(false);
    expect(canRemove({ userId: 'a', role: 'ADMIN' }, list[2]!, list)).toBe(true);
    expect(canRemove({ userId: 'a', role: 'ADMIN' }, list[0]!, list)).toBe(false);
    expect(canRemove({ userId: 's', role: 'STAFF' }, list[2]!, list)).toBe(true);
    expect(canRemove({ userId: 's', role: 'STAFF' }, list[1]!, list)).toBe(false);
    const two = [...list, m('o2', 'OWNER')];
    expect(canRemove({ userId: 'o', role: 'OWNER' }, two[0]!, two)).toBe(true);
  });

  it('đổi vai trò: chỉ OWNER, không hạ OWNER cuối cùng', () => {
    const list = [m('o', 'OWNER'), m('s', 'STAFF')];
    expect(canChangeRole('OWNER', list[1]!, list)).toBe(true);
    expect(canChangeRole('OWNER', list[0]!, list)).toBe(false);
    expect(canChangeRole('ADMIN', list[1]!, list)).toBe(false);
  });
});
