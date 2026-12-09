'use client';
import { BUILTIN_ICONS } from '@saas/schema';
import { createContext, useContext } from 'react';
import { ICON_LABELS, fieldValue, getProp, setProp, type Field, type Props } from '../lib/builder';
import { LINK_OPTIONS, linkToValue, valueToLink } from '../../../lib/forms';
import { ColorField } from '../../../components/ui/ColorField';
import { ImagePickerField } from './ImagePickerField';

/** Danh mục và sản phẩm của shop, cho ô chọn nguồn dữ liệu và ô chọn liên kết. */
export const CatalogOptions = createContext<{ categories: { id: string; label: string }[]; links: { value: string; label: string }[] }>({ categories: [], links: [] });

export function FieldInput({ field, props, onChange }: { field: Field; props: Props; onChange: (next: Props) => void }) {
  const value = getProp(props, field.key);
  const put = (v: unknown) => onChange(setProp(props, field.key, v));
  const type = (raw: string) => put(fieldValue(field, raw));
  const catalog = useContext(CatalogOptions);
  const linkOptions = [...LINK_OPTIONS, ...catalog.links];

  if (field.type === 'category' && getProp(props, field.showWhen[0]) !== field.showWhen[1]) return null;

  if (field.type === 'image') {
    return (
      <ImagePickerField
        label={field.label}
        value={(value as string | undefined)}
        onChange={(url) => put(url)}
      />
    );
  }

  if (field.type === 'bool') {
    return (
      <label className="check">
        <input type="checkbox" checked={(value as boolean | undefined) ?? field.default} onChange={(e) => put(e.target.checked)} /> {field.label}
      </label>
    );
  }

  let control;
  if (field.type === 'select') {
    control = (
      <select value={String(value ?? field.default)} onChange={(e) => type(e.target.value)}>
        {field.options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'icon') {
    control = (
      <select value={(value as string | undefined) ?? ''} onChange={(e) => put(e.target.value || undefined)}>
        <option value="">Mặc định</option>
        {BUILTIN_ICONS.map((i) => (
          <option key={i} value={i}>
            {ICON_LABELS[i]}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'category') {
    control = (
      <select value={(value as string | undefined) ?? ''} onChange={(e) => put(e.target.value || undefined)}>
        <option value="">Chọn danh mục…</option>
        {catalog.categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
        {!!value && !catalog.categories.some((c) => c.id === value) && <option value={value as string}>Danh mục đã xóa</option>}
      </select>
    );
  } else if (field.type === 'link') {
    const current = linkToValue(value as Parameters<typeof linkToValue>[0]);
    control = (
      <select value={current} onChange={(e) => put(valueToLink(e.target.value))}>
        {linkOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        {!linkOptions.some((o) => o.value === current) && <option value={current}>Liên kết hiện tại</option>}
      </select>
    );
  } else if (field.type === 'textarea') {
    control = <textarea rows={3} maxLength={field.max} value={(value as string | undefined) ?? ''} onChange={(e) => type(e.target.value)} />;
  } else if (field.type === 'number') {
    control = <input type="number" min={field.min} max={field.max} value={(value as number | undefined) ?? ''} placeholder={String(field.default)} onChange={(e) => type(e.target.value)} />;
  } else {
    control = <input maxLength={field.max} value={(value as string | undefined) ?? ''} onChange={(e) => type(e.target.value)} />;
  }

  return (
    <label className="field">
      <span>
        {field.label}
        {field.type === 'text' && field.required && ' *'}
      </span>
      {control}
    </label>
  );
}

/** Màu tùy chọn: không đặt thì dùng màu theo giao diện chung. */
export function OptionalColor({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <ColorField label={label} value={value} onChange={onChange}>
      <button type="button" className="btn btn--link" disabled={!value} onClick={() => onChange(undefined)}>
        {value ? 'Về mặc định' : 'Đang mặc định'}
      </button>
    </ColorField>
  );
}
