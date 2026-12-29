/**
 * Địa chỉ `/` có hai mặt (S571): khách lạ thấy trang chủ giới thiệu, người đã đăng nhập thấy Tổng quan.
 * Cookie phiên chỉ gửi cho `/api`, nên lúc dựng trang máy chủ không biết ai đang vào. `portal.signed` chỉ nói "máy này có phiên",
 * không phải quyền: sửa tay thì cũng chỉ thấy khung Tổng quan trống rồi về trang đăng nhập.
 * Luật đổi trang nằm ở `next.config.mjs`.
 */
export const SIGNED_COOKIE = 'portal.signed';
