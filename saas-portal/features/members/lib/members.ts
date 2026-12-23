import type { T } from '../../../lib/i18n/messages';

export type Role = 'OWNER' | 'ADMIN' | 'STAFF';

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

export interface MemberEvent {
  action: string;
  createdAt: string;
  role: Role | null;
  targetEmail: string | null;
  actorName: string | null;
  targetName: string | null;
}

/** Một dòng nhật ký. Mỗi hành động là một câu trọn vì trật tự từ mỗi ngôn ngữ một khác; hành động lạ thì hiện mã. */
export function eventText(e: MemberEvent, t: T<'members'>, role: T<'shell'>): string {
  const args = { actor: e.actorName ?? t('log.someone'), target: e.targetName ?? e.targetEmail ?? '' };
  const key = `log.event.${e.action}` as 'log.event.member_invited';
  const text = t.has(key) ? t(key, args) : t('log.other', { ...args, action: e.action });
  return e.role ? t('log.withRole', { text, role: role(`role.${e.role}`) }) : text;
}
