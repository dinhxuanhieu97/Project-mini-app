/** Khóa lưu trong trình duyệt dùng chung giữa các trang. */
export const SHOP_KEY = 'portal.shop';
/** Câu báo hiện một lần ở trang kế tiếp trong Portal. */
export const FLASH_KEY = 'portal.flash';
/** Email điền sẵn ở trang đăng nhập khi đã chọn "Ghi nhớ tài khoản". Không bao giờ lưu mật khẩu. */
export const LOGIN_EMAIL_KEY = 'portal.login-email';
/** Chữ đang gõ dở ở trang đăng nhập, giữ qua lần tải lại khi đổi ngôn ngữ. Không bao giờ có mật khẩu. */
export const LOGIN_DRAFT_KEY = 'portal.login-draft';
/** Tín hiệu "tab này đã vào được Portal" cho tab đang ở trang đăng nhập (S471). Giá trị chỉ là giờ ghi, không có token hay dữ liệu người dùng. */
export const SIGNED_IN_SIGNAL_KEY = 'portal.signed-in-at';
