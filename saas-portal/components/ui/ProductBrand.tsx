/** Dấu hiệu của sản phẩm. app/icon.svg vẽ cùng hình này cho tab trình duyệt. */
export function ProductBrand() {
  return (
    <span className="product-brand">
      <i className="product-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="currentColor">
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="8" rx="4" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
          <rect x="13" y="13" width="8" height="8" rx="2" />
        </svg>
      </i>
      <span>Mini App Portal</span>
    </span>
  );
}
