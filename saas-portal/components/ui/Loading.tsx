'use client';
import { useTranslations } from 'use-intl';

type Props = {
  /** Câu cho trình đọc màn hình, mặc định "Đang tải…". */
  label?: string;
  /** rows: danh sách; fields: form; page: cả trang, có vạch tiêu đề. */
  shape?: 'rows' | 'fields' | 'page';
  /** Số dòng hoặc số ô; lấy gần bằng nội dung thật để trang không nhảy khi dữ liệu về. */
  count?: number;
  /** Độ cao một dòng. */
  size?: 's' | 'm' | 'l';
  /** Ô thứ mấy là ô nhiều dòng (chỉ dùng với fields). */
  tall?: number;
};

/** Khung chờ lần tải đầu. Giữ sẵn chỗ ngay, nhưng 300ms sau mới hiện hình để mạng nhanh không bị chớp. */
export function Loading({ label, shape = 'rows', count = 6, size = 's', tall }: Props) {
  const common = useTranslations('common');
  const items = Array.from({ length: count }, (_, n) => n);
  return (
    <div className="loading" role="status">
      <span className="sr-only">{label ?? common('loading')}</span>
      {shape === 'page' && <span aria-hidden="true" className="loading__title" />}
      {shape === 'fields' ? (
        <div aria-hidden="true" className="form-cols">
          {items.map((n) => (
            <div key={n} className={n === tall ? 'loading__field form-cols__full' : 'loading__field'}>
              <span className="loading__label" />
              <span className={n === tall ? 'loading__box loading__box--tall' : 'loading__box'} />
            </div>
          ))}
          <span className="loading__button form-cols__full" />
        </div>
      ) : (
        items.map((n) => <span key={n} aria-hidden="true" className={`loading__row loading__row--${size}`} />)
      )}
    </div>
  );
}
