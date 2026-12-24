'use client';
import { VOUCHER_STYLES, type AppConfig, type PublicVoucher, type VoucherStyle } from '@saas/schema';
import { useTranslations } from 'use-intl';
import { ShopTicket } from './VoucherPreview';

interface Props {
  value: VoucherStyle;
  /** Vé đang soạn: hình nhỏ dùng đúng số shop đang nhập. */
  voucher: PublicVoucher;
  theme?: AppConfig['theme'];
  disabled?: boolean;
  onChange: (style: VoucherStyle) => void;
}

/** Chọn mẫu vé bằng hình thu nhỏ. Bên trong là radio thật; tên mẫu là nhãn đọc được. */
export function VoucherStylePicker({ value, voucher, theme, disabled, onChange }: Props) {
  const t = useTranslations('vouchers.form');
  return (
    <fieldset className="voucher-style" disabled={disabled}>
      <legend>{t('style')}</legend>
      <div className="voucher-style__list">
        {VOUCHER_STYLES.map((style) => (
          <label key={style}>
            <input type="radio" className="sr-only" name="style" value={style} checked={style === value} onChange={() => onChange(style)} />
            <span className="voucher-style__shot" aria-hidden="true">
              <ShopTicket voucher={{ ...voucher, style }} theme={theme} className="voucher-style__ticket" />
            </span>
            <span>{t(`styles.${style}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
