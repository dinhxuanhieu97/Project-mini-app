export type Role = 'OWNER' | 'ADMIN' | 'STAFF';

export const ROLE_LABEL: Record<Role, string> = { OWNER: 'Chủ cửa hàng', ADMIN: 'Quản lý', STAFF: 'Nhân viên' };
export const ROLE_HINT: Record<Role, string> = {
  OWNER: 'Toàn quyền, kể cả thanh toán, ví Credit và thành viên. Phải bật xác thực 2 lớp.',
  ADMIN: 'Sửa giao diện, nội dung, xử lý đơn; mời được Nhân viên.',
  STAFF: 'Xử lý đơn hàng và lịch hẹn; các phần khác chỉ xem.',
};

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
  twoFactorEnabled: boolean;
  joinedAt: string;
}
export interface Invite {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
}

/** Vai trò người đang thao tác được mời (khớp API: OWNER mời mọi vai trò, ADMIN chỉ mời STAFF). */
export function invitableRoles(me: Role): Role[] {
  if (me === 'OWNER') return ['STAFF', 'ADMIN', 'OWNER'];
  if (me === 'ADMIN') return ['STAFF'];
  return [];
}

export const ownerCount = (members: Member[]) => members.filter((m) => m.role === 'OWNER').length;

/** Gỡ được không: OWNER gỡ mọi người, ADMIN gỡ STAFF, ai cũng tự rời; không gỡ OWNER cuối cùng. */
export function canRemove(me: { userId: string; role: Role }, target: Member, members: Member[]): boolean {
  if (target.role === 'OWNER' && ownerCount(members) <= 1) return false;
  return target.userId === me.userId || me.role === 'OWNER' || (me.role === 'ADMIN' && target.role === 'STAFF');
}

/** Chỉ OWNER đổi vai trò; không hạ OWNER cuối cùng. */
export function canChangeRole(me: Role, target: Member, members: Member[]): boolean {
  return me === 'OWNER' && !(target.role === 'OWNER' && ownerCount(members) <= 1);
}

export const EVENT_LABEL: Record<string, string> = {
  member_invited: 'mời',
  invite_revoked: 'hủy lời mời',
  invite_accepted: 'nhận lời mời',
  member_role_changed: 'đổi vai trò',
  member_removed: 'gỡ',
  shop_deleted: 'xóa cửa hàng',
  shop_restored: 'khôi phục cửa hàng',
};
