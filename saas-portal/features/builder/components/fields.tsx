'use client';
import Link from 'next/link';
import { BUILTIN_ICONS, RUNTIME_CAPABILITIES } from '@saas/schema';
import { createContext, useContext } from 'react';
import { useTranslations } from 'use-intl';
import { ICON_LABELS, RUNTIME_VERSION, fieldValue, getProp, setProp, type Field, type Props } from '../lib/builder';
import { linkOptions as pageLinkOptions, linkToValue, valueToLink } from '../../../lib/forms';
import { ColorField } from '../../../components/ui/ColorField';
import { ImagePickerField } from './ImagePickerField';
import { SelectMenu } from '../../../components/ui/SelectMenu';

/** Danh mục và sản phẩm của shop, cho ô chọn nguồn dữ liệu và ô chọn liên kết. */
export const CatalogOptions = createContext<{ categories: { id: string; label: string }[]; links: { value: string; label: string }[]; phone?: string; profileLoaded?: boolean }>({ categories: [], links: [] });

export function FieldInput({ field, props, onChange }: { field: Field; props: Props; onChange: (next: Props) => void }) {
  const value = getProp(props, field.key);
  const put = (v: unknown) => onChange(setProp(props, field.key, v));
  const type = (raw: string) => put(fieldValue(field, raw));
  const catalog = useContext(CatalogOptions);
  const t = useTranslations('content');
  const linkOptions = [...pageLinkOptions(t), ...catalog.links];
  if (RUNTIME_CAPABILITIES[RUNTIME_VERSION]!.linkActions.includes('call')) {
    linkOptions.push({ value: 'call', label: 'Gọi điện cho cửa hàng' });
  }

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

  const choose = (current: string, options: { value: string; label: string }[], pick: (value: string) => void) => (
    <SelectMenu label={field.label} value={current} options={options} onChange={pick} />
  );
  if (field.type === 'select') return choose(String(value ?? field.default), field.options.map(([v, l]) => ({ value: String(v), label: l })), type);
  if (field.type === 'icon') {
    return choose((value as string | undefined) ?? '', [{ value: '', label: 'Mặc định' }, ...BUILTIN_ICONS.map((i) => ({ value: i, label: ICON_LABELS[i] }))], (v) => put(v || undefined));
  }
  if (field.type === 'category') {
    const current = (value as string | undefined) ?? '';
    const known = catalog.categories.map((c) => ({ value: c.id, label: c.label }));
    const gone = current && !known.some((o) => o.value === current) ? [{ value: current, label: 'Danh mục đã xóa' }] : [];
    return choose(current, [{ value: '', label: 'Chọn danh mục…' }, ...known, ...gone], (v) => put(v || undefined));
  }
  if (field.type === 'link') {
    const current = linkToValue(value as Parameters<typeof linkToValue>[0]);
    const gone = linkOptions.some((o) => o.value === current) ? [] : [{ value: current, label: 'Liên kết hiện tại' }];
    return (
      <>
        {choose(current, [...linkOptions, ...gone], (v) => put(valueToLink(v)))}
        {current === 'call' && catalog.profileLoaded && !catalog.phone && (
          <p className="muted" role="status">Chưa có số điện thoại. <Link href="/profile">Nhập ở Thông tin cửa hàng</Link></p>
        )}
      </>
    );
  }

  let control;
  if (field.type === 'textarea') {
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
