import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Thẻ có hình lớn, nút hành động hiện khi rê chuột. Dùng cho MỌI danh sách thẻ có nút bấm (Kho mẫu, Đổi mẫu, sau này là danh sách khác);
 * không tự viết lại hiệu ứng này ở nơi khác (design_rules.md, mục Component Portal).
 *
 * - Máy có chuột: phủ mờ lên hình, hiện mô tả và các nút khi rê chuột hoặc khi Tab vào một nút.
 * - Màn cảm ứng: không có rê chuột nên các nút luôn hiện, nằm dưới hình (không giấu việc quan trọng sau rê chuột).
 * - Bấm vào hình mở trang chi tiết (`cover`).
 * Component không gọi API; nghiệp vụ nằm ở nơi dùng.
 */
export interface HoverActionCardProps {
  /** Tên hiện dưới thẻ. */
  title: string;
  /** Mô tả ngắn, chỉ hiện trong lớp phủ khi rê chuột. */
  summary?: string;
  /** Nhãn góc trên bên trái, ví dụ tên ngành. */
  badge?: string;
  /** Ảnh nền làm mờ phía sau hình chính. */
  backdropUrl?: string;
  /** Màu dự phòng (mã hex đã kiểm) khi chưa có ảnh nền. */
  tone?: { primary: string; background: string };
  /** Vùng bấm phủ lên hình: có `href` thì là liên kết, không thì là nút. */
  cover: { label: string; href?: string; onClick?: () => void };
  /** Các nút hành động, dùng class `btn`. */
  actions: ReactNode;
  /** Hình chính, đặt giữa phần nền. */
  children: ReactNode;
}

export function HoverActionCard({ title, summary, badge, backdropUrl, tone, cover, actions, children }: HoverActionCardProps) {
  const vars = tone ? ({ '--hac-tc': tone.primary, '--hac-tb': tone.background } as CSSProperties) : undefined;
  return (
    <article className="hac" style={vars}>
      <div className="hac__media">
        <div className="hac__stage">
          {backdropUrl && <div className="hac__bg" style={{ backgroundImage: `url(${JSON.stringify(backdropUrl)})` }} aria-hidden />}
          {badge && <span className="hac__badge">{badge}</span>}
          {children}
        </div>
        {cover.href ? (
          <Link className="hac__cover" href={cover.href} aria-label={cover.label} tabIndex={-1} />
        ) : (
          <button type="button" className="hac__cover" onClick={cover.onClick} aria-label={cover.label} tabIndex={-1} />
        )}
        <div className="hac__actions">
          {summary && <p className="hac__summary">{summary}</p>}
          {actions}
        </div>
      </div>
      <h2 className="hac__title">{title}</h2>
    </article>
  );
}
