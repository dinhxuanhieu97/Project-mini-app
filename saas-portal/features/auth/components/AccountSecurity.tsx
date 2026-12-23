'use client';
import { useState } from 'react';
import { SignInMethods } from './SignInMethods';
import { TwoFactorSettings } from './TwoFactorSettings';

/** Thẻ Cách đăng nhập có thể không hiện: biết chắc rồi mới vẽ thẻ xác thực 2 lớp, để thẻ này không đổi chỗ (S414). */
export function AccountSecurity() {
  const [ready, setReady] = useState(false);
  return (
    <>
      <SignInMethods onReady={() => setReady(true)} />
      {ready && <TwoFactorSettings />}
    </>
  );
}
