import type { CSSProperties, ElementType, ReactNode } from 'react';

/**
 * Thẻ có hình lớn, nút hành động hiện khi rê chuột. Dùng cho MỌI danh sách thẻ có nút bấm
 * (Kho mẫu và Đổi mẫu ở Portal, khu Mẫu theo ngành ở trang giới thiệu, sau này là danh sách khác);
 * không tự viết lại hiệu ứng này ở nơi khác (design_rules.md, mục Component Portal). CSS: `hover-action-card.css`.
 *
 * - Máy có chuột: phủ mờ lên hình, hiện mô tả và các nút khi rê chuột hoặc khi Tab vào một nút.
 * - Màn cảm ứng: không có rê chuột nên các nút luôn hiện, nằm dưới hình (không giấu việc quan trọng sau rê chuột).
 * - Bấm vào hình mở trang chi tiết (`cover`).
 * Component không gọi API; nghiệp vụ nằm ở nơi dùng.
 */
export interface HoverActionCardProps {
  /** Tên hiện dưới thẻ. */
  title: string;
  /** Thẻ tiêu đề; mặc định `h2`, dùng `h3` khi khu đặt thẻ đã có `h2`. */
  titleAs?: 'h2' | 'h3';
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
  /** Component liên kết cho `cover.href`: Portal truyền `next/link`; mặc định `<a>` (liên kết sang app khác). */
  linkAs?: ElementType;
  /** Các nút hành động, dùng class `btn`. */
  actions: ReactNode;
  /** Hình chính, đặt giữa phần nền. */
  children: ReactNode;
}

export function HoverActionCard({ title, titleAs: Title = 'h2', summary, badge, backdropUrl, tone, cover, linkAs: LinkTag = 'a', actions, children }: HoverActionCardProps) {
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
          <LinkTag className="hac__cover" href={cover.href} aria-label={cover.label} tabIndex={-1} />
        ) : (
          <button type="button" className="hac__cover" onClick={cover.onClick} aria-label={cover.label} tabIndex={-1} />
        )}
        <div className="hac__actions">
          {summary && <p className="hac__summary">{summary}</p>}
          {actions}
        </div>
      </div>
      <Title className="hac__title">{title}</Title>
    </article>
  );
}
