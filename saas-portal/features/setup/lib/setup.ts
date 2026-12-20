/** Các bước bắt đầu của cửa hàng: dựng từ tình trạng thật do API trả về. */
import type { SetupStatus } from '@saas/schema';

export interface SetupStep {
  id: 'content' | 'booking' | 'publish' | 'bank' | 'email';
  title: string;
  why: string;
  done: boolean;
  optional?: boolean;
  /** Không có = người dùng này không làm được bước đó. */
  action?: { label: string; href: string } | { label: string; publish: true };
}

export function setupSteps(s: SetupStatus, isOwner: boolean): SetupStep[] {
  const sellsServices = s.services > 0 && s.services >= s.products;
  const kind = sellsServices ? 'service' : 'product';
  const noun = sellsServices ? 'dịch vụ' : 'sản phẩm';
  const empty = s.services + s.products === 0;
  const ownerOnly = (why: string, action: { label: string; href: string }) => (isOwner ? { why, action } : { why: `${why} Chỉ chủ cửa hàng cài được.` });

  const steps: (SetupStep | false)[] = [
    {
      id: 'content',
      title: empty ? 'Thêm sản phẩm hoặc dịch vụ' : 'Thay nội dung mẫu',
      why: empty
        ? 'Mini App chưa có gì để khách chọn.'
        : s.sampleLeft
          ? `Còn ${s.sampleLeft} mục mẫu chưa sửa. Tên, giá và ảnh mẫu chỉ để minh họa; nếu đã xuất bản, thay đổi hiện ngay trên bản web.`
          : 'Không còn mục mẫu nào chưa sửa.',
      done: !empty && s.sampleLeft === 0,
      action: { label: empty ? 'Thêm sản phẩm' : `Sửa ${noun}`, href: `/content/${empty ? 'product' : kind}` },
    },
    s.services > 0 && {
      id: 'booking',
      title: 'Bật đặt lịch',
      why: s.bookingEnabled ? 'Khách đặt lịch được trong Mini App.' : 'Khách chưa đặt lịch được. Kiểm tra ngày, giờ mở cửa, chọn “Nhận đặt lịch trong Mini App” rồi lưu.',
      done: s.bookingEnabled,
      action: { label: 'Cài đặt đặt lịch', href: '/bookings?muc=cai-dat' },
    },
    {
      id: 'publish',
      title: 'Xuất bản',
      why: s.published ? 'Bản web đã được xuất bản.' : 'Xuất bản để có bản web đầu tiên.',
      done: s.published,
      action: { label: 'Xuất bản', publish: true },
    },
    s.products > 0 && {
      id: 'bank',
      title: 'Thêm tài khoản nhận chuyển khoản',
      optional: true,
      done: s.bankAccount,
      ...(s.bankAccount
        ? { why: 'Khách chuyển khoản được khi đặt hàng.' }
        : ownerOnly('Chưa cài thì khách chỉ trả tiền khi nhận hàng.', { label: 'Thêm tài khoản', href: '/payments' })),
    },
    {
      id: 'email',
      title: 'Bật email báo đơn và lịch mới',
      optional: true,
      done: s.emailEnabled,
      ...(s.emailEnabled
        ? { why: 'Đơn và lịch mới được gửi về email.' }
        : ownerOnly('Chưa bật thì bạn chỉ biết đơn, lịch mới khi đang mở Portal.', { label: 'Cài email', href: '/alerts' })),
    },
  ];
  return steps.filter((x): x is SetupStep => !!x);
}

/** Cảnh báo cạnh nút xuất bản: chỉ trước lần xuất bản đầu, khi còn mục mẫu chưa sửa. */
export function publishWarning(s: SetupStatus) {
  if (s.published || s.sampleLeft === 0) return null;
  const { action } = setupSteps(s, true)[0]!;
  return {
    text: `Còn ${s.sampleLeft} mục mẫu chưa sửa. Khi xuất bản, tên, giá và ảnh minh họa của các mục này sẽ hiện trên bản web.`,
    action: action && 'href' in action ? action : null,
  };
}

/** Nhắc sau khi đổi mẫu (S169): hàng mẫu cũ vẫn còn. Chưa xuất bản lần nào thì `publishWarning` đã nhắc rồi. */
export function sampleReminder(s: SetupStatus) {
  if (!s.published || s.sampleLeft === 0) return null;
  const { action } = setupSteps(s, true)[0]!;
  return action && 'href' in action ? { text: `Còn ${s.sampleLeft} mục hàng mẫu chưa sửa từ lúc tạo cửa hàng.`, href: action.href, label: action.label } : null;
}

/** Bước mở sẵn: bước chưa xong đầu tiên mà người này làm được. */
export const nextStep = (steps: SetupStep[]) => steps.find((s) => !s.optional && !s.done && s.action)?.id ?? null;

export function setupProgress(steps: SetupStep[]) {
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.done).length;
  return { done, total: required.length, all: done === required.length };
}
