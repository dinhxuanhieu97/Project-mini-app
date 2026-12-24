/** Dấu cho biết mật khẩu xác nhận vừa được máy chủ chấp nhận. Chỉ là chữ mờ: ô vẫn trống, không giữ mật khẩu. */
export const VERIFIED_MASK = '***********';

export const passwordPlaceholder = (verified: boolean | undefined, fallback: string | undefined) => (verified ? VERIFIED_MASK : fallback);
