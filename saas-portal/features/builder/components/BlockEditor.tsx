'use client';
import type { BlockData } from '@saas/blocks';
import { BLOCK_DEFINITIONS, isBlockType, type BlockProps, type RawBlock } from '@saas/schema';
import { ImagePickerField } from './ImagePickerField';
import { LevelSelect, RADIUS_LEVELS, SHADOW_LEVELS, SPACE_LEVELS } from './LevelSelect';
import Link from 'next/link';
import { blockSource } from '../lib/block-source';
import { BLOCK_META, VARIANT_LABELS, getProp, move, setProp, type Props } from '../lib/builder';
import { FieldInput, OptionalColor } from './fields';
import { IconButton } from '../../../components/ui/IconButton';
import { ShopLogoField } from './ShopLogoField';
import { SelectMenu } from '../../../components/ui/SelectMenu';

export function BlockEditor({ block, data, onChange }: { block: RawBlock; data: BlockData | undefined; onChange: (next: RawBlock) => void }) {
  if (!isBlockType(block.type)) return <p className="muted">Loại khối này không còn được hỗ trợ. Hãy xóa khối.</p>;
  const meta = BLOCK_META[block.type];
  const source = blockSource(block.type, data);
  const setProps = (props: Props) => onChange({ ...block, props });
  const look = (block.props.style ?? {}) as NonNullable<BlockProps<'news'>['style']>;
  const setLook = (key: string, value: unknown) => setProps(setProp(block.props, `style.${key}`, value));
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
          <SelectMenu label="Kiểu hiển thị" value={block.variant} options={variants.map((v) => ({ value: v, label: VARIANT_LABELS[v] ?? v }))} onChange={(variant) => onChange({ ...block, variant })} />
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
          <summary>Khung và màu của khối</summary>
          <div className="stack">
            <button type="button" className="btn btn--ghost" disabled={!block.props.style} onClick={() => setProps(setProp(block.props, 'style', undefined))}>
              Về mặc định
            </button>
            {(
              [
                ['style.titleColor', 'Màu tiêu đề'],
                ['style.accentColor', 'Màu nhấn'],
                ['style.background', 'Màu nền khối'],
              ] as const
            ).map(([key, label]) => (
              <OptionalColor key={key} label={label} value={getProp(block.props, key) as string | undefined} onChange={(v) => setProps(setProp(block.props, key, v))} />
            ))}
            <OptionalColor label="Màu nền chuyển xuống" value={look.backgroundTo} onChange={(v) => setLook('backgroundTo', v)} />
            <ImagePickerField label="Ảnh nền khối" value={look.backgroundImage} onChange={(v) => setLook('backgroundImage', v)} />
            <LevelSelect label="Góc khối" levels={RADIUS_LEVELS} value={look.radius} onChange={(v) => setLook('radius', v)} />
            <LevelSelect label="Khoảng cách với khối khác" levels={SPACE_LEVELS} value={look.margin} onChange={(v) => setLook('margin', v)} />
            <LevelSelect label="Khoảng đệm bên trong" levels={SPACE_LEVELS} value={look.padding} onChange={(v) => setLook('padding', v)} />
            <LevelSelect label="Đổ bóng" levels={SHADOW_LEVELS} value={look.shadow} onChange={(v) => setLook('shadow', v)} />
          </div>
        </details>
      </div>
    </div>
  );
}
