import type { CSSProperties, ReactNode } from 'react';

/**
 * Khung điện thoại minh họa: viền titan, kính đen, đảo camera, nút cạnh và thanh trạng thái (S353).
 * Dùng cho MỌI hình điện thoại (thẻ Kho mẫu, chi tiết mẫu, khung xem trước ở Giao diện và Tổng quan, trang giới thiệu);
 * không tự vẽ viền máy ở nơi khác. CSS: `phone-mockup.css`.
 *
 * Mọi kích thước tính theo bề ngang máy nên viền giữ đúng tỉ lệ ở mọi cỡ.
 * - Mặc định: máy rộng bằng khung chứa (tối đa `maxWidth` px).
 * - `screenWidth`: màn hình có bề ngang cố định (px), máy ôm vừa quanh màn hình đó.
 */
export interface PhoneMockupProps {
  /** Nội dung màn hình, nằm dưới thanh trạng thái. */
  children: ReactNode;
  maxWidth?: number;
  screenWidth?: number;
  /** Màu thanh trạng thái, cho màn hình có đầu trang tô màu. Mặc định nền trắng chữ đen. */
  status?: { background: string; color: string };
}

/** Phần bề ngang máy dành cho màn hình; phần còn lại là viền hai bên (khớp `--pm-edge` trong CSS). */
export const SCREEN_RATIO = 375 / 395;

export function PhoneMockup({ children, maxWidth, screenWidth, status }: PhoneMockupProps) {
  const width = screenWidth === undefined ? undefined : screenWidth / SCREEN_RATIO;
  const outer = (width === undefined ? { maxWidth } : { width, '--pm-u': `${width / 100}px` }) as CSSProperties;
  return (
    <div className="phone-mock" style={outer}>
      <div className="phone-mock__body">
        <div className="phone-mock__screen">
          {/* Thanh trạng thái chỉ để trang trí, giống trên máy thật. */}
          <div className="phone-mock__status" style={status} aria-hidden="true">
            <span>9:41</span>
            <span className="phone-mock__island" />
            <svg viewBox="0 0 62 12" fill="currentColor">
              <path d="M0 8h3v4H0zM5 5.5h3V12H5zM10 3h3v9h-3zM15 0h3v12h-3z" />
              <g fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 4.5a10 10 0 0 1 14 0M25.8 7.6a6 6 0 0 1 8.4 0" />
              </g>
              <circle cx="30" cy="10.4" r="1.5" />
              <rect x="42.5" y=".5" width="17" height="11" rx="3" fill="none" stroke="currentColor" opacity=".5" />
              <rect x="44" y="2" width="12" height="8" rx="1.6" />
              <path d="M61 4v4a2 2 0 0 0 0-4z" opacity=".5" />
            </svg>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
