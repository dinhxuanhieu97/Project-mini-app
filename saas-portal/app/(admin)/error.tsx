'use client';
import { useTranslations } from 'use-intl';
import { CrashNotice } from '../../components/ui/CrashNotice';

/** Một trang quản trị lỗi khi vẽ: menu vẫn còn, chỉ phần nội dung đổi thành lời báo. */
export default function AdminError() {
  const t = useTranslations('common');
  return <CrashNotice title={t('crash.title')} body={t('crash.body')} retry={t('retry')} />;
}
