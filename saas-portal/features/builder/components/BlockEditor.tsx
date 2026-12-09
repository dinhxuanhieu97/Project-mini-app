'use client';
import type { BlockData } from '@saas/blocks';
import { BLOCK_DEFINITIONS, isBlockType, type RawBlock } from '@saas/schema';
import Link from 'next/link';
import { blockSource } from '../lib/block-source';
import { BLOCK_META, VARIANT_LABELS, getProp, move, setProp, type Props } from '../lib/builder';
import { FieldInput, OptionalColor } from './fields';
import { IconButton } from '../../../components/ui/IconButton';
import { ShopLogoField } from './ShopLogoField';

export function BlockEditor({ block, data, onChange }: { block: RawBlock; data: BlockData | undefined; onChange: (next: RawBlock) => void }) {
  if (!isBlockType(block.type)) return <p className="muted">Loại khối này không còn được hỗ trợ. Hãy xóa khối.</p>;
  const meta = BLOCK_META[block.type];
  const source = blockSource(block.type, data);
  const setProps = (props: Props) => onChange({ ...block, props });
  const items = (block.props.items as Props[] | undefined) ?? [];
  const setItems = (next: Props[]) => setProps({ ...block.props, items: next });
  const variants = BLOCK_DEFINITIONS[block.type].variants as readonly string[];

  return (
    <div className="block-item__body">
      <div className="stack">
        {source && (
          <div className="source">
            <p>{source.hint}</p>
            {source.images.length > 0 && (
              <div className="image-row">
                {source.images.map((url, i) => (
                  <img key={`${url}-${i}`} src={url} alt="" />
                ))}
              </div>
            )}
            {source.status && <p className="muted">{source.status}</p>}
            <Link className="btn btn--ghost" href={source.href}>
              {source.action}
            </Link>
          </div>
        )}
        {(block.type === 'header' || block.type === 'cta_oa') && (
          <ShopLogoField
            legacyUrl={typeof block.props.logoUrl === 'string' ? block.props.logoUrl : undefined}
            onUseShopLogo={() => setProps(setProp(block.props, 'logoUrl', undefined))}
          />
        )}
        {variants.length > 1 && (
          <label className="field">
            <span>Kiểu hiển thị</span>
            <select value={block.variant} onChange={(e) => onChange({ ...block, variant: e.target.value })}>
              {variants.map((v) => (
                <option key={v} value={v}>
                  {VARIANT_LABELS[v] ?? v}
                </option>
              ))}
            </select>
          </label>
        )}
        {meta.fields.map((f) => (
          <FieldInput key={f.key} field={f} props={block.props} onChange={setProps} />
        ))}
        {meta.items && (
          <>
            {items.map((item, i) => (
              <div className="sub-item" key={i}>
                <div className="actions">
                  <strong style={{ flex: 1 }}>
                    {meta.items!.label} {i + 1}
                  </strong>
                  <IconButton icon="up" tip="Đưa lên" aria-label={`Đưa ${meta.items!.label} ${i + 1} lên`} disabled={i === 0} onClick={() => setItems(move(items, i, i - 1))} />
                  <IconButton icon="down" tip="Đưa xuống" aria-label={`Đưa ${meta.items!.label} ${i + 1} xuống`} disabled={i === items.length - 1} onClick={() => setItems(move(items, i, i + 1))} />
                  <IconButton icon="trash" tip="Xóa" aria-label={`Xóa ${meta.items!.label} ${i + 1}`} disabled={items.length === 1} onClick={() => setItems(items.filter((_, n) => n !== i))} />
                </div>
                {meta.items!.fields.map((f) => (
                  <FieldInput key={f.key} field={f} props={item} onChange={(next) => setItems(items.map((x, n) => (n === i ? next : x)))} />
                ))}
              </div>
            ))}
            <button type="button" className="btn btn--ghost" disabled={items.length >= meta.items.max} onClick={() => setItems([...items, meta.items!.create()])}>
              Thêm {meta.items.label.toLowerCase()}
            </button>
          </>
        )}
        <details>
          <summary>Màu riêng của khối</summary>
          <div className="stack">
            {(
              [
                ['style.titleColor', 'Màu tiêu đề'],
                ['style.accentColor', 'Màu nhấn'],
                ['style.background', 'Màu nền khối'],
              ] as const
            ).map(([key, label]) => (
              <OptionalColor key={key} label={label} value={getProp(block.props, key) as string | undefined} onChange={(v) => setProps(setProp(block.props, key, v))} />
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
