import type { PoolClient } from 'pg';

/** Việc ghi thêm trong cùng transaction với thay đổi, ví dụ nhật ký nền tảng: ghi lỗi thì thay đổi cũng bị hủy. */
export type InSameTx = (c: PoolClient) => Promise<void>;

export interface LockedUser {
  id: string;
  email: string;
  pending_email: string | null;
  last_seen_at: Date | null;
  /** NULL: tài khoản tạo bằng Google/Facebook, chưa đặt mật khẩu. */
  password_hash: string | null;
  disabled_at: Date | null;
  locked_until: Date | null;
  email_verified_at: Date | null;
  totp_secret_enc: string | null;
  totp_pending_enc: string | null;
  totp_enabled_at: Date | null;
  totp_last_step: string | null;
}

/**
 * Khóa dòng `users` tới hết transaction và đọc trạng thái mới nhất (S212, S213).
 * Mọi thao tác cấp phiên, thu hồi phiên, cấp hoặc dùng liên kết tài khoản, bật hoặc tắt 2FA phải gọi hàm này
 * TRƯỚC khi đụng `auth_sessions` hay `account_tokens`: cùng một thứ tự khóa thì không khóa chéo, và việc
 * đặt lại mật khẩu không bỏ sót phiên đang được tạo dở. Không băm mật khẩu hay gửi thư trong lúc giữ khóa.
 */
export async function lockUser(c: PoolClient, userId: string): Promise<LockedUser | undefined> {
  const r = await c.query<LockedUser>(
    `SELECT id, email, pending_email, last_seen_at, password_hash, disabled_at, locked_until, email_verified_at, totp_secret_enc, totp_pending_enc, totp_enabled_at, totp_last_step
     FROM users WHERE id = $1 FOR UPDATE`,
    [userId],
  );
  return r.rows[0];
}
