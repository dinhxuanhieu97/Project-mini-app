/**
 * Chữ của thư gửi người dùng Portal (ADR-006). Thư do chính người nhận vừa thao tác đi theo ngôn ngữ trình duyệt của họ (S547);
 * thư nền và thư người khác bấm gửi đi theo ngôn ngữ đã lưu ở tài khoản. Tên cửa hàng, sản phẩm, khách giữ nguyên như dữ liệu.
 */
import type { PaymentReview } from '@saas/schema';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { apiLocale } from './i18n';

export const UserLocale = z.enum(['vi', 'en', 'zh-CN'], { message: 'Ngôn ngữ phải là vi, en hoặc zh-CN' });
export type UserLocale = z.infer<typeof UserLocale>;

/** Ngôn ngữ lúc tạo tài khoản: header `x-locale` của Portal; không có là tiếng Việt. */
export const localeOfRequest = (header: unknown): UserLocale => apiLocale(header) ?? 'vi';

type Queryable = Pick<Pool | PoolClient, 'query'>;

/** Ngôn ngữ của người có tài khoản dùng email này; chưa có tài khoản thì undefined. */
export const localeOfEmail = async (q: Queryable, email: string): Promise<UserLocale | undefined> =>
  (await q.query('SELECT locale FROM users WHERE email = $1', [email])).rows[0]?.locale;

/** `x-locale` của yêu cầu đang xử lý, do `localizeErrors` đặt. */
export const requestLocale = new AsyncLocalStorage<UserLocale>();

/** Ngôn ngữ cho thư gửi người đang thao tác: trình duyệt của họ, không có thì tài khoản, cuối cùng là tiếng Anh. */
export const localeForRequester = async (q: Queryable, email: string): Promise<UserLocale> =>
  requestLocale.getStore() ?? (await localeOfEmail(q, email)) ?? 'en';

/** Thư của cửa hàng gửi chung một lần tới nhiều email nên dùng một ngôn ngữ: của chủ vào cửa hàng sớm nhất. Gọi trong ngữ cảnh RLS của shop. */
export const localeOfShop = async (c: Queryable, merchantId: string): Promise<UserLocale> =>
  (
    await c.query(
      `SELECT u.locale FROM merchant_members mm JOIN users u ON u.id = mm.user_id
       WHERE mm.merchant_id = $1 AND mm.role = 'OWNER' ORDER BY mm.created_at, u.id LIMIT 1`,
      [merchantId],
    )
  ).rows[0]?.locale ?? 'vi';

const TAG: Record<UserLocale, string> = { vi: 'vi-VN', en: 'en-GB', 'zh-CN': 'zh-CN' };
const VN = { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' } as const;
export const mailDate = (d: Date, l: UserLocale) => new Intl.DateTimeFormat(TAG[l], VN).format(d);
export const mailTime = (d: Date, l: UserLocale) => new Intl.DateTimeFormat(TAG[l], { ...VN, hour: '2-digit', minute: '2-digit' }).format(d);
export const mailVnd = (n: number, l: UserLocale) => `${n.toLocaleString(TAG[l])}đ`;

interface Mail {
  subject: string;
  text: string;
}
type Role = 'OWNER' | 'ADMIN' | 'STAFF';

export interface MailText {
  reset(link: string | null, minutes: number): Mail;
  verify(link: string | null, days: number): Mail;
  changeEmail(link: string | null, days: number): Mail;
  passwordChanged: Mail;
  twoFactorOn: Mail;
  twoFactorOff: Mail;
  supportReset: Mail;
  shopStatus(name: string, suspended: boolean, reason: string): Mail;
  linked(provider: string): Mail;
  unlinked(provider: string): Mail;
  invite(p: { shop: string; inviter: string; role: Role; link: string; days: number }): Mail;
  plan: {
    subject: Record<'7d' | '1d' | 'expired', (shop: string, plan: string, date: string) => string>;
    expired(shop: string, plan: string, date: string): string[];
    soon(shop: string, plan: string, date: string): string[];
    see: string;
    footer: string;
  };
  test: Mail;
  noReply: string;
  order: {
    paidHead: string;
    newHead: string;
    paidSubject(code: string, total: string): string;
    newSubject(code: string, total: string): string;
    code: string;
    customer: string;
    money: Record<'subtotal' | 'discount' | 'shipping', string>;
    shippingLater: string;
    shippingFree: string;
    total: string;
    pickup: string;
    payment: string;
    paid: string;
    cod: string;
    bankPart: string;
    bankWaiting: string;
    gatewayPart: (gateway: string) => string;
    gatewayWaiting: (gateway: string) => string;
    see: string;
  };
  booking: {
    remindSubject: string;
    newSubject: string;
    remindHead: string;
    newHead: string;
    code: string;
    time: string;
    service: string;
    staff: string;
    customer: string;
    see: string;
  };
  feedback: { subject: string; head: string; code: string; phone: string; see: string };
  payment: { subject(amount: string): string; head: string; amount: string; time: string; order: string; reason: string; reasons: Record<PaymentReview, string>; see: string };
  colon: string;
}

const lines = (...l: string[]) => l.join('\n');

export const MAIL: Record<UserLocale, MailText> = {
  vi: {
    colon: ': ',
    reset: (link, minutes) => ({
      subject: '[Mini App Portal] Đặt lại mật khẩu',
      text: lines(
        'Bạn (hoặc ai đó) vừa yêu cầu đặt lại mật khẩu cho tài khoản Mini App Portal dùng email này.',
        '',
        `Đặt mật khẩu mới tại: ${link}`,
        '',
        `Liên kết dùng được một lần trong ${minutes} phút. Không phải bạn yêu cầu thì bỏ qua thư này, mật khẩu cũ vẫn dùng được.`,
      ),
    }),
    verify: (link, days) => ({
      subject: '[Mini App Portal] Xác minh email',
      text: lines(
        'Chào mừng bạn đến với Mini App Portal.',
        '',
        `Xác minh email tại: ${link}`,
        '',
        `Liên kết dùng được trong ${days} ngày. Không phải bạn đăng ký thì đừng bấm liên kết: ai đó đã dùng email của bạn. Bạn có thể bỏ qua thư này.`,
      ),
    }),
    changeEmail: (link, days) => ({
      subject: '[Mini App Portal] Xác nhận email đăng nhập',
      text: lines(
        'Đội hỗ trợ Mini App Portal đề nghị dùng địa chỉ này làm email đăng nhập cho một tài khoản.',
        '',
        `Xác nhận tại: ${link}`,
        '',
        `Liên kết dùng được trong ${days} ngày và chỉ có tác dụng khi bạn đăng nhập đúng tài khoản đó. Bạn không yêu cầu thì đừng bấm, có thể bỏ qua thư này.`,
      ),
    }),
    passwordChanged: {
      subject: '[Mini App Portal] Mật khẩu đã được đổi',
      text: lines(
        'Mật khẩu tài khoản Mini App Portal của bạn vừa được đặt lại. Mọi phiên đăng nhập cũ đã bị đăng xuất.',
        '',
        'Không phải bạn đổi thì hãy dùng "Quên mật khẩu" ngay để lấy lại tài khoản và liên hệ hỗ trợ.',
      ),
    },
    twoFactorOn: {
      subject: '[Mini App Portal] Đã bật xác thực 2 lớp',
      text: 'Tài khoản Mini App Portal của bạn vừa bật xác thực 2 lớp. Các phiên đăng nhập khác đã bị đăng xuất.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" ngay và liên hệ hỗ trợ.',
    },
    shopStatus: (name, suspended, reason) => ({
      subject: suspended ? 'Tạm ngưng cửa hàng' : 'Mở lại cửa hàng',
      text: `Cửa hàng “${name}” đã được ${suspended ? "tạm ngưng" : "mở lại"}.\nLý do: ${reason}`,
    }),
    supportReset: { subject: 'Đội hỗ trợ đã tắt xác thực 2 lớp', text: 'Bạn đã được đăng xuất trên mọi thiết bị. Hãy đăng nhập Portal và bật lại xác thực 2 lớp. Nếu bạn không yêu cầu thay đổi này, hãy liên hệ hỗ trợ ngay.' },
    twoFactorOff: {
      subject: '[Mini App Portal] Đã tắt xác thực 2 lớp',
      text: 'Tài khoản Mini App Portal của bạn vừa tắt xác thực 2 lớp. Nếu bạn là chủ cửa hàng, bạn sẽ không sửa được cửa hàng cho đến khi bật lại.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" ngay và liên hệ hỗ trợ.',
    },
    linked: (name) => ({
      subject: `[Mini App Portal] Đã nối đăng nhập bằng ${name}`,
      text: `Tài khoản Mini App Portal của bạn vừa nối với một tài khoản ${name}. Từ nay bạn đăng nhập được bằng ${name}.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" để đổi mật khẩu ngay, rồi vào Cài đặt gỡ ${name}.`,
    }),
    unlinked: (name) => ({
      subject: `[Mini App Portal] Đã gỡ đăng nhập bằng ${name}`,
      text: `Tài khoản Mini App Portal của bạn vừa gỡ ${name}. Từ nay không đăng nhập bằng ${name} được nữa.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" để đổi mật khẩu ngay.`,
    }),
    invite: ({ shop, inviter, role, link, days }) => ({
      subject: `[Mini App Portal] Lời mời tham gia cửa hàng ${shop}`,
      text: lines(
        `${inviter} mời bạn tham gia quản lý cửa hàng "${shop}" trên Mini App Portal với vai trò ${{ OWNER: 'Chủ cửa hàng', ADMIN: 'Quản lý', STAFF: 'Nhân viên' }[role]}.`,
        '',
        `Nhận lời mời tại: ${link}`,
        '',
        `Liên kết dùng được một lần trong ${days} ngày. Không quen cửa hàng này thì bỏ qua thư.`,
      ),
    }),
    plan: {
      subject: {
        expired: (shop, plan) => `[${shop}] Gói ${plan} đã hết hạn, chỉnh sửa đang bị khóa`,
        '1d': (shop, plan, date) => `[${shop}] Gói ${plan} hết hạn ngày mai (${date})`,
        '7d': (shop, plan, date) => `[${shop}] Gói ${plan} sắp hết hạn (${date})`,
      },
      expired: (shop, plan, date) => [
        `Gói ${plan} của cửa hàng ${shop} đã hết hạn ngày ${date}.`,
        'Ứng dụng của khách và đơn hàng vẫn hoạt động bình thường, nhưng chưa sửa được giao diện, nội dung và ảnh cho đến khi gia hạn.',
      ],
      soon: (shop, plan, date) => [
        `Gói ${plan} của cửa hàng ${shop} hết hạn ngày ${date}.`,
        'Sau ngày này ứng dụng của khách vẫn chạy, nhưng giao diện, nội dung và ảnh sẽ bị khóa chỉnh sửa. Gia hạn trước để không gián đoạn.',
      ],
      see: 'Xem tài nguyên',
      footer: 'Thư tự động từ Mini App Portal, không cần trả lời.',
    },
    test: { subject: 'Thư thử từ Mini App Portal', text: 'Cấu hình gửi email hoạt động. Cửa hàng sẽ nhận thư theo các lựa chọn trong trang Thông báo.' },
    noReply: 'Thư tự động, không cần trả lời.',
    order: {
      paidHead: 'Đơn đã nhận đủ tiền.',
      newHead: 'Có đơn hàng mới từ Mini App.',
      paidSubject: (code, total) => `Đã nhận đủ tiền đơn ${code}: ${total}`,
      newSubject: (code, total) => `Đơn mới ${code}: ${total}`,
      code: 'Mã đơn',
      customer: 'Khách',
      money: { subtotal: 'Tiền hàng', discount: 'Giảm giá', shipping: 'Phí giao' },
      shippingLater: 'chưa tính, báo khách khi xác nhận',
      shippingFree: 'Miễn phí',
      total: 'Tổng',
      pickup: 'Khách tới lấy',
      payment: 'Thanh toán',
      paid: 'Đã thanh toán',
      cod: 'Trả khi nhận hàng',
      bankPart: 'Chuyển khoản, chưa đủ tiền',
      bankWaiting: 'Chuyển khoản, chờ tiền về',
      gatewayPart: (g) => `${g}, chưa đủ tiền`,
      gatewayWaiting: (g) => `${g}, chờ tiền về`,
      see: 'Xem đơn',
    },
    booking: {
      remindSubject: 'Sắp đến lịch hẹn',
      newSubject: 'Lịch hẹn mới',
      remindHead: 'Sắp đến giờ hẹn. Gọi nhắc khách nếu cần.',
      newHead: 'Có lịch hẹn mới từ Mini App, đang chờ xác nhận.',
      code: 'Mã lịch',
      time: 'Giờ hẹn',
      service: 'Dịch vụ',
      staff: 'Nhân viên',
      customer: 'Khách',
      see: 'Xem lịch',
    },
    feedback: {
      subject: 'Phản ánh mới',
      head: 'Có phản ánh mới từ Mini App.',
      code: 'Mã phản ánh',
      phone: 'Số điện thoại người gửi',
      see: 'Xem phản ánh',
    },
    payment: {
      subject: (amount) => `Khoản ${amount} cần kiểm tra`,
      head: 'Có một khoản tiền vừa về mà hệ thống chưa chắc là của đơn nào.',
      amount: 'Số tiền',
      time: 'Lúc',
      order: 'Đơn hàng',
      reason: 'Lý do',
      reasons: {
        UNMATCHED: 'Không tìm thấy mã đơn trong nội dung',
        AMBIGUOUS: 'Nội dung có nhiều mã đơn',
        OVERPAID: 'Nhiều hơn số tiền của đơn',
        ORDER_CLOSED: 'Đơn đã hủy',
        OTHER_ACCOUNT: 'Vào tài khoản khác tài khoản đang cài',
        AMOUNT_MISMATCH: 'Số tiền nhận khác số tiền của mã',
        ALREADY_MARKED: 'Đơn đã được bấm "Đã nhận tiền" trước đó, có thể là cùng một khoản',
      },
      see: 'Xem và xử lý',
    },
  },
  en: {
    colon: ': ',
    reset: (link, minutes) => ({
      subject: '[Mini App Portal] Reset your password',
      text: lines(
        'You (or someone else) asked to reset the password of the Mini App Portal account that uses this email.',
        '',
        `Set a new password here: ${link}`,
        '',
        `You can use this link once. It expires in ${minutes} minutes. If you didn’t ask for this, ignore this email. Your current password still works.`,
      ),
    }),
    verify: (link, days) => ({
      subject: '[Mini App Portal] Verify your email',
      text: lines(
        'Welcome to Mini App Portal.',
        '',
        `Verify your email here: ${link}`,
        '',
        `The link works for ${days} days. If you didn’t sign up, don’t open the link: someone else used your email address. You can ignore this email.`,
      ),
    }),
    changeEmail: (link, days) => ({
      subject: '[Mini App Portal] Confirm your sign-in email',
      text: lines(
        'Mini App Portal support proposed this address as the sign-in email of an account.',
        '',
        `Confirm here: ${link}`,
        '',
        `The link works for ${days} days and only after signing in to that account. If you didn’t ask for this, don’t open it; you can ignore this email.`,
      ),
    }),
    passwordChanged: {
      subject: '[Mini App Portal] Your password was changed',
      text: lines(
        'The password of your Mini App Portal account was just reset. All earlier sessions have been signed out.',
        '',
        'If this wasn’t you, use “Forgot password” now to get your account back, then contact support.',
      ),
    },
    twoFactorOn: {
      subject: '[Mini App Portal] Two-step verification is on',
      text: 'Two-step verification was just turned on for your Mini App Portal account. All other sessions have been signed out.\n\nIf this wasn’t you, use “Forgot password” now and contact support.',
    },
    shopStatus: (name, suspended, reason) => ({
      subject: suspended ? 'Shop suspended' : 'Shop reopened',
      text: `Your shop “${name}” has been ${suspended ? "suspended" : "reopened"}.\nReason: ${reason}`,
    }),
    supportReset: { subject: 'Support turned off two-step verification', text: 'You have been signed out on all devices. Sign in to Portal and turn two-step verification back on. If you did not request this change, contact support immediately.' },
    twoFactorOff: {
      subject: '[Mini App Portal] Two-step verification is off',
      text: 'Two-step verification was just turned off for your Mini App Portal account. If you own a shop, you can’t edit it until you turn this back on.\n\nIf this wasn’t you, use “Forgot password” now and contact support.',
    },
    linked: (name) => ({
      subject: `[Mini App Portal] ${name} sign-in linked`,
      text: `Your Mini App Portal account was just linked to a ${name} account. You can now sign in with ${name}.\n\nIf this wasn’t you, use “Forgot password” to change your password now, then unlink ${name} in Settings.`,
    }),
    unlinked: (name) => ({
      subject: `[Mini App Portal] ${name} sign-in unlinked`,
      text: `${name} was just unlinked from your Mini App Portal account. You can no longer sign in with ${name}.\n\nIf this wasn’t you, use “Forgot password” to change your password now.`,
    }),
    invite: ({ shop, inviter, role, link, days }) => ({
      subject: `[Mini App Portal] Invitation to join ${shop}`,
      text: lines(
        `${inviter} invited you to help run the shop “${shop}” on Mini App Portal. Your role: ${{ OWNER: 'Owner', ADMIN: 'Manager', STAFF: 'Staff' }[role]}.`,
        '',
        `Accept the invitation here: ${link}`,
        '',
        `You can use this link once. It expires in ${days} days. If you don’t know this shop, ignore this email.`,
      ),
    }),
    plan: {
      subject: {
        expired: (shop, plan) => `[${shop}] The ${plan} plan has expired and editing is locked`,
        '1d': (shop, plan, date) => `[${shop}] The ${plan} plan expires tomorrow (${date})`,
        '7d': (shop, plan, date) => `[${shop}] The ${plan} plan expires soon (${date})`,
      },
      expired: (shop, plan, date) => [
        `${shop}’s ${plan} plan expired on ${date}.`,
        'Your customers’ app and orders still work as usual, but you can’t edit the design, content or photos until you renew.',
      ],
      soon: (shop, plan, date) => [
        `${shop}’s ${plan} plan expires on ${date}.`,
        'After that date your customers’ app keeps running, but editing the design, content and photos will be locked. Renew before then to avoid any interruption.',
      ],
      see: 'See your usage',
      footer: 'Automatic email from Mini App Portal. No reply needed.',
    },
    test: { subject: 'Test email from Mini App Portal', text: 'Your email settings work. Your shop will get emails according to the choices on the Notifications page.' },
    noReply: 'Automatic email. No reply needed.',
    order: {
      paidHead: 'This order has been paid in full.',
      newHead: 'You have a new order from the Mini App.',
      paidSubject: (code, total) => `Order ${code} fully paid: ${total}`,
      newSubject: (code, total) => `New order ${code}: ${total}`,
      code: 'Order code',
      customer: 'Customer',
      money: { subtotal: 'Subtotal', discount: 'Discount', shipping: 'Delivery fee' },
      shippingLater: 'not set yet, tell the customer when you confirm',
      shippingFree: 'Free',
      total: 'Total',
      pickup: 'Customer will pick up',
      payment: 'Payment',
      paid: 'Paid',
      cod: 'Pay on delivery',
      bankPart: 'Bank transfer, partly paid',
      bankWaiting: 'Bank transfer, waiting for the money',
      gatewayPart: (g) => `${g}, partly paid`,
      gatewayWaiting: (g) => `${g}, waiting for the money`,
      see: 'See orders',
    },
    booking: {
      remindSubject: 'Upcoming booking',
      newSubject: 'New booking',
      remindHead: 'This booking starts soon. Call the customer to remind them if needed.',
      newHead: 'You have a new booking from the Mini App, waiting for you to confirm.',
      code: 'Booking code',
      time: 'Time',
      service: 'Service',
      staff: 'Staff',
      customer: 'Customer',
      see: 'See bookings',
    },
    feedback: {
      subject: 'New feedback',
      head: 'You have new feedback from the Mini App.',
      code: 'Feedback code',
      phone: 'Sender’s phone number',
      see: 'See feedback',
    },
    payment: {
      subject: (amount) => `A payment of ${amount} needs checking`,
      head: 'Money has arrived, but the system isn’t sure which order it belongs to.',
      amount: 'Amount',
      time: 'Time',
      order: 'Order',
      reason: 'Reason',
      reasons: {
        UNMATCHED: 'No order code found in the transfer note',
        AMBIGUOUS: 'The transfer note has several order codes',
        OVERPAID: 'More than the order amount',
        ORDER_CLOSED: 'The order was canceled',
        OTHER_ACCOUNT: 'Paid into a different account from the one set up',
        AMOUNT_MISMATCH: 'The amount received differs from the payment code',
        ALREADY_MARKED: 'The order was already marked “Money received”, so this may be the same payment',
      },
      see: 'See and resolve',
    },
  },
  'zh-CN': {
    colon: '：',
    reset: (link, minutes) => ({
      subject: '[Mini App Portal] 重置密码',
      text: lines(
        '您（或其他人）刚刚申请重置使用此邮箱的 Mini App Portal 账号密码。',
        '',
        `请在此设置新密码：${link}`,
        '',
        `链接仅可使用一次，${minutes} 分钟内有效。如非您本人操作，请忽略本邮件，原密码仍可使用。`,
      ),
    }),
    verify: (link, days) => ({
      subject: '[Mini App Portal] 验证邮箱',
      text: lines('欢迎使用 Mini App Portal。', '', `请在此验证邮箱：${link}`, '', `链接 ${days} 天内有效。如非您本人注册，请勿点击链接：有人使用了您的邮箱。您可以忽略本邮件。`),
    }),
    changeEmail: (link, days) => ({
      subject: '[Mini App Portal] 确认登录邮箱',
      text: lines(
        'Mini App Portal 支持团队提议将此地址用作某个账号的登录邮箱。',
        '',
        `请在此确认：${link}`,
        '',
        `链接在 ${days} 天内有效，且仅在登录该账号后生效。如果这不是你的请求，请不要打开链接，忽略本邮件即可。`,
      ),
    }),
    passwordChanged: {
      subject: '[Mini App Portal] 密码已更改',
      text: lines('您的 Mini App Portal 账号密码刚刚被重置，之前的所有登录均已退出。', '', '如非您本人操作，请立即使用“忘记密码”找回账号，并联系客服。'),
    },
    twoFactorOn: {
      subject: '[Mini App Portal] 已开启两步验证',
      text: '您的 Mini App Portal 账号刚刚开启了两步验证，其他登录均已退出。\n\n如非您本人操作，请立即使用“忘记密码”，并联系客服。',
    },
    shopStatus: (name, suspended, reason) => ({
      subject: suspended ? '店铺已暂停' : '店铺已恢复',
      text: `店铺“${name}”已${suspended ? "暂停营业" : "恢复营业"}。\n原因：${reason}`,
    }),
    supportReset: { subject: '支持团队已关闭两步验证', text: '你的所有设备均已退出登录。请登录 Portal 重新开启两步验证。如果你未申请此更改，请立即联系支持团队。' },
    twoFactorOff: {
      subject: '[Mini App Portal] 已关闭两步验证',
      text: '您的 Mini App Portal 账号刚刚关闭了两步验证。如果您是店主，重新开启之前将无法编辑店铺。\n\n如非您本人操作，请立即使用“忘记密码”，并联系客服。',
    },
    linked: (name) => ({
      subject: `[Mini App Portal] 已绑定 ${name} 登录`,
      text: `您的 Mini App Portal 账号刚刚绑定了一个 ${name} 账号，今后可以使用 ${name} 登录。\n\n如非您本人操作，请立即使用“忘记密码”更改密码，然后在“设置”中解除 ${name} 绑定。`,
    }),
    unlinked: (name) => ({
      subject: `[Mini App Portal] 已解除 ${name} 绑定`,
      text: `您的 Mini App Portal 账号刚刚解除了 ${name} 绑定，今后无法再使用 ${name} 登录。\n\n如非您本人操作，请立即使用“忘记密码”更改密码。`,
    }),
    invite: ({ shop, inviter, role, link, days }) => ({
      subject: `[Mini App Portal] 邀请您加入店铺 ${shop}`,
      text: lines(
        `${inviter} 邀请您在 Mini App Portal 上共同管理店铺“${shop}”，您的角色：${{ OWNER: '店主', ADMIN: '管理员', STAFF: '员工' }[role]}。`,
        '',
        `请在此接受邀请：${link}`,
        '',
        `链接仅可使用一次，${days} 天内有效。如果您不认识该店铺，请忽略本邮件。`,
      ),
    }),
    plan: {
      subject: {
        expired: (shop, plan) => `[${shop}] ${plan} 套餐已到期，编辑功能已锁定`,
        '1d': (shop, plan, date) => `[${shop}] ${plan} 套餐明天到期（${date}）`,
        '7d': (shop, plan, date) => `[${shop}] ${plan} 套餐即将到期（${date}）`,
      },
      expired: (shop, plan, date) => [
        `店铺 ${shop} 的 ${plan} 套餐已于 ${date} 到期。`,
        'Mini App 和订单仍正常运行，但续费之前无法修改店铺装修、内容和图片。',
      ],
      soon: (shop, plan, date) => [
        `店铺 ${shop} 的 ${plan} 套餐将于 ${date} 到期。`,
        '到期后 Mini App 仍会运行，但店铺装修、内容和图片将无法编辑。请提前续费，以免中断。',
      ],
      see: '查看资源用量',
      footer: '本邮件由 Mini App Portal 自动发送，无需回复。',
    },
    test: { subject: '来自 Mini App Portal 的测试邮件', text: '邮件发送设置正常。店铺将按照“通知”页面中的选择接收邮件。' },
    noReply: '本邮件为自动发送，无需回复。',
    order: {
      paidHead: '该订单款项已全部到账。',
      newHead: 'Mini App 有新订单。',
      paidSubject: (code, total) => `订单 ${code} 已全额到账：${total}`,
      newSubject: (code, total) => `新订单 ${code}：${total}`,
      code: '订单编号',
      customer: '客户',
      money: { subtotal: '商品金额', discount: '优惠', shipping: '配送费' },
      shippingLater: '待定，请在确认时告知客户',
      shippingFree: '免费',
      total: '合计',
      pickup: '客户到店自取',
      payment: '付款',
      paid: '已付款',
      cod: '货到付款',
      bankPart: '银行转账，尚未付清',
      bankWaiting: '银行转账，等待到账',
      gatewayPart: (g) => `${g}，尚未付清`,
      gatewayWaiting: (g) => `${g}，等待到账`,
      see: '查看订单',
    },
    booking: {
      remindSubject: '预约即将开始',
      newSubject: '新预约',
      remindHead: '预约时间快到了，如有需要请致电提醒客户。',
      newHead: 'Mini App 有新预约，等待您确认。',
      code: '预约编号',
      time: '预约时间',
      service: '服务',
      staff: '员工',
      customer: '客户',
      see: '查看预约',
    },
    feedback: { subject: '新的意见反馈', head: 'Mini App 有新的意见反馈。', code: '反馈编号', phone: '反馈人电话', see: '查看反馈' },
    payment: {
      subject: (amount) => `有一笔 ${amount} 的款项需要核对`,
      head: '有一笔款项到账，但系统无法确定属于哪个订单。',
      amount: '金额',
      time: '时间',
      order: '订单',
      reason: '原因',
      reasons: {
        UNMATCHED: '转账备注中没有订单编号',
        AMBIGUOUS: '转账备注中有多个订单编号',
        OVERPAID: '超过订单金额',
        ORDER_CLOSED: '订单已取消',
        OTHER_ACCOUNT: '转入的账户与当前设置的账户不同',
        AMOUNT_MISMATCH: '收到的金额与付款码金额不同',
        ALREADY_MARKED: '该订单此前已标记为“已收款”，可能是同一笔款项',
      },
      see: '查看并处理',
    },
  },
};
