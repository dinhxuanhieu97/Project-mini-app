/** Các bước bắt đầu của cửa hàng: dựng từ tình trạng thật do API trả về. */
import type { SetupStatus } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

type Text = T<'setup'>;

export interface SetupStep {
  id: 'content' | 'booking' | 'publish' | 'bank' | 'email';
  title: string;
  why: string;
  done: boolean;
  optional?: boolean;
  /** Không có = người dùng này không làm được bước đó. */
  action?: { label: string; href: string } | { label: string; publish: true };
}

export function setupSteps(s: SetupStatus, isOwner: boolean, t: Text): SetupStep[] {
  const sellsServices = s.services > 0 && s.services >= s.products;
  const kind = sellsServices ? 'service' : 'product';
  const empty = s.services + s.products === 0;
  const ownerOnly = (id: 'bank' | 'email', href: string) =>
    isOwner ? { why: t(`step.${id}.todo`), action: { label: t(`step.${id}.action`), href } } : { why: t(`step.${id}.ownerOnly`) };

  const steps: (SetupStep | false)[] = [
    {
      id: 'content',
      title: t(empty ? 'step.content.add' : 'step.content.replace'),
      why: empty
        ? t('step.content.empty')
        : s.sampleLeft
          ? t('step.content.left', { n: s.sampleLeft })
          : t('step.content.clean'),
      done: !empty && s.sampleLeft === 0,
      action: { label: empty ? t('step.content.addProduct') : t(`fix.${kind}`), href: `/content/${empty ? 'product' : kind}` },
    },
    s.services > 0 && {
      id: 'booking',
      title: t('step.booking.title'),
      why: t(s.bookingEnabled ? 'step.booking.on' : 'step.booking.off'),
      done: s.bookingEnabled,
      action: { label: t('step.booking.action'), href: '/bookings?muc=cai-dat' },
    },
    {
      id: 'publish',
      title: t('step.publish.title'),
      why: t(s.published ? 'step.publish.done' : 'step.publish.todo'),
      done: s.published,
      action: { label: t('step.publish.title'), publish: true },
    },
    s.products > 0 && {
      id: 'bank',
      title: t('step.bank.title'),
      optional: true,
      done: s.bankAccount,
      ...(s.bankAccount
        ? { why: t('step.bank.done') }
        : ownerOnly('bank', '/payments')),
    },
    {
      id: 'email',
      title: t('step.email.title'),
      optional: true,
      done: s.emailEnabled,
      ...(s.emailEnabled
        ? { why: t('step.email.done') }
        : ownerOnly('email', '/alerts')),
    },
  ];
  return steps.filter((x): x is SetupStep => !!x);
}

/** Cảnh báo cạnh nút xuất bản: chỉ trước lần xuất bản đầu, khi còn mục mẫu chưa sửa. */
export function publishWarning(s: SetupStatus, t: Text) {
  if (s.published || s.sampleLeft === 0) return null;
  const { action } = setupSteps(s, true, t)[0]!;
  return {
    text: t('publishWarning', { n: s.sampleLeft }),
    action: action && 'href' in action ? action : null,
  };
}

/** Nhắc sau khi đổi mẫu (S169): hàng mẫu cũ vẫn còn. Chưa xuất bản lần nào thì `publishWarning` đã nhắc rồi. */
export function sampleReminder(s: SetupStatus, t: Text) {
  if (!s.published || s.sampleLeft === 0) return null;
  const { action } = setupSteps(s, true, t)[0]!;
  return action && 'href' in action ? { text: t('sampleLeft', { n: s.sampleLeft }), href: action.href, label: action.label } : null;
}

/** Bước mở sẵn: bước chưa xong đầu tiên mà người này làm được. */
export const nextStep = (steps: SetupStep[]) => steps.find((s) => !s.optional && !s.done && s.action)?.id ?? null;

export function setupProgress(steps: SetupStep[]) {
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.done).length;
  return { done, total: required.length, all: done === required.length };
}
