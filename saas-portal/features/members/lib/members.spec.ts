import { translator } from '../../../lib/i18n/messages';
import { canChangeRole, canRemove, eventText, invitableRoles, type Member, type MemberEvent } from './members';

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

describe('nhật ký thành viên', () => {
  const event = (patch: Partial<MemberEvent>): MemberEvent => ({ action: 'member_invited', createdAt: '', role: null, targetEmail: null, actorName: 'Lan', targetName: null, ...patch });
  const text = (locale: 'vi' | 'en' | 'zh-CN', patch: Partial<MemberEvent>) => eventText(event(patch), translator(locale, 'members'), translator(locale, 'shell'));

  it('mỗi ngôn ngữ một câu trọn, kèm vai trò', () => {
    const e = { targetEmail: 'an@x.vn', role: 'STAFF' as const };
    expect(text('vi', e)).toBe('Lan mời an@x.vn (Nhân viên)');
    expect(text('en', e)).toBe('Lan invited an@x.vn (Staff)');
    expect(text('zh-CN', e)).toBe('Lan 邀请了 an@x.vn（员工）');
  });

  it('không rõ người làm, hành động chưa có câu', () => {
    expect(text('vi', { action: 'shop_restored', actorName: null })).toBe('Ai đó khôi phục cửa hàng');
    expect(text('vi', { action: 'shop_purged', targetName: 'Mai' })).toBe('Lan shop_purged Mai');
  });
});
