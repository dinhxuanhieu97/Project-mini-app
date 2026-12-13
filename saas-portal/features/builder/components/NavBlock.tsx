'use client';
import type { AppConfig } from '@saas/schema';
import { NAV_BLOCK_ID, navSummary } from '../lib/builder';
import { NavEditor } from './Settings';

interface Props {
  config: AppConfig;
  open: boolean;
  disabled: boolean;
  onToggle: (id: string | null) => void;
  onChange: (config: AppConfig) => void;
}

/** Thanh menu dưới đáy hiện thành một thẻ ghim cuối danh sách khối: không kéo, ẩn hay xóa được (S181). */
export function NavBlock({ config, open, disabled, onToggle, onChange }: Props) {
  return (
    <div id={`edit-${NAV_BLOCK_ID}`} className={open ? 'block-item block-item--open' : 'block-item'}>
      <div className="block-item__head">
        <button
          type="button"
          className="block-item__title"
          aria-expanded={open}
          aria-label="Sửa Thanh menu"
          disabled={disabled}
          onClick={() => onToggle(open ? null : NAV_BLOCK_ID)}
        >
          <strong>Thanh menu</strong>
          <small>{navSummary(config.navigation)}</small>
        </button>
        <small className="muted">Luôn ở dưới cùng</small>
      </div>
      {open && (
        <div className="block-item__body">
          <NavEditor config={config} disabled={disabled} onChange={onChange} />
        </div>
      )}
    </div>
  );
}
