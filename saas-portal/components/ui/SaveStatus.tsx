'use client';
import { useTranslations } from 'use-intl';

/** Tình trạng lưu, đặt cạnh nút Lưu để thấy ngay ở chỗ vừa bấm. */
export function SaveStatus({ saved, dirty, failed }: { saved: boolean; dirty: boolean; failed: boolean }) {
  const t = useTranslations('common.save');
  const [tone, text] = failed
    ? ['error', t('failed')]
    : saved
      ? ['ok', t('saved')]
      : dirty
        ? ['dirty', t('dirty')]
        : ['ok', ''];
  // Luôn có mặt trong trang để trình đọc màn hình đọc được khi chữ đổi.
  return (
    <span role="status" className={`save-status save-status--${tone}`}>
      {text}
    </span>
  );
}
