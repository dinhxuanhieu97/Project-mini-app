'use client';
import './globals.css';
import { useEffect, useState } from 'react';
import { CrashNotice } from '../components/ui/CrashNotice';
import { crashText } from '../lib/crash-text';

/** Lỗi ngoài khu quản trị hoặc ở chính khung chung: thay cả trang. */
export default function GlobalError() {
  const [cookies, setCookies] = useState('');
  useEffect(() => setCookies(document.cookie), []);
  const { locale, ...text } = crashText(cookies);
  return (
    <html lang={locale}>
      <body>
        <div className="center">
          <CrashNotice {...text} />
        </div>
      </body>
    </html>
  );
}
