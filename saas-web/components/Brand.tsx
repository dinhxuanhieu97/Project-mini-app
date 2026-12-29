import { site } from '../content/site';

export function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <rect x="3" y="3" width="8" height="8" rx="2" />
      <rect x="13" y="3" width="8" height="8" rx="4" />
      <rect x="3" y="13" width="8" height="8" rx="2" />
      <rect x="13" y="13" width="8" height="8" rx="2" />
    </svg>
  );
}

/** Logo nền tảng: cùng hình với Portal (components/ui/ProductBrand) và app/icon.svg. */
export function Brand() {
  return (
    <>
      <span className="brand__mark" aria-hidden="true"><BrandMark /></span>
      {site.name}
    </>
  );
}
