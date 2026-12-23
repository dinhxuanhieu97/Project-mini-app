'use client';
import type { BlockData } from '@saas/blocks';
import type { AppConfig, BlockType, RawBlock } from '@saas/schema';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { MAX_BLOCKS, blockName, duplicateBlock, move, newBlock, reorderById } from '../lib/builder';
import { dragText } from '../lib/drag-text';
import { BlockEditor } from './BlockEditor';
import { BlockPicker } from './BlockPicker';
import { IconButton } from '../../../components/ui/IconButton';

interface Props {
  blocks: RawBlock[];
  errors: Record<string, string[]>;
  selected: string | null;
  disabled: boolean;
  shopName: string;
  theme: AppConfig['theme'];
  /** Nội dung CMS đang hiện, để khối chỉ đúng chỗ sửa. */
  data: BlockData | undefined;
  onSelect: (id: string | null) => void;
  onChange: (blocks: RawBlock[]) => void;
}

interface ItemProps {
  block: RawBlock;
  index: number;
  total: number;
  errors?: string[];
  selected: boolean;
  disabled: boolean;
  data: BlockData | undefined;
  confirm: string | null;
  onSelect: (id: string | null) => void;
  onChange: (block: RawBlock) => void;
  onMove: (from: number, to: number) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onConfirm: (id: string | null) => void;
}

function SortableBlockItem({
  block: b,
  index: i,
  total,
  errors: errs,
  selected: open,
  disabled,
  data,
  confirm,
  onSelect,
  onChange,
  onMove,
  onDelete,
  onDuplicate,
  onConfirm,
}: ItemProps) {
  const t = useTranslations('builder');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: b.id,
    disabled,
    attributes: { roleDescription: t('dragging.role') },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
  };

  const label = blockName(b.type, t);
  const name = t('list.named', { block: label, n: i + 1 });
  const summary = String(b.props.title ?? '');

  return (
    <div
      ref={setNodeRef}
      style={style}
      id={`edit-${b.id}`}
      className={['block-item', open && 'block-item--open', errs && 'block-item--error'].filter(Boolean).join(' ')}
    >
      <div className="block-item__head">
        <span
          className="grip"
          data-tip={t('list.drag')}
          {...attributes}
          {...listeners}
          aria-label={t('list.dragItem', { name })}
          aria-disabled={disabled || undefined}
        >
          ⠿
        </span>
        <button
          type="button"
          className="block-item__title"
          aria-expanded={open}
          aria-label={t('list.edit', { name })}
          onClick={() => onSelect(open ? null : b.id)}
        >
          <strong>{label}</strong>
          <small>
            {b.hidden ? t('list.hidden') : summary || t('list.shown')}
            {errs && ` · ${t('list.errors', { n: errs.length })}`}
          </small>
        </button>
        <IconButton icon="up" tip={t('move.up')} aria-label={t('move.upItem', { name })} disabled={i === 0} onClick={() => onMove(i, i - 1)} />
        <IconButton icon="down" tip={t('move.down')} aria-label={t('move.downItem', { name })} disabled={i === total - 1} onClick={() => onMove(i, i + 1)} />
        <IconButton
          icon={b.hidden ? 'eyeOff' : 'eye'}
          tip={t(b.hidden ? 'list.show' : 'list.hide')}
          aria-label={t(b.hidden ? 'list.showItem' : 'list.hideItem', { name })}
          onClick={() => onChange({ ...b, hidden: !b.hidden })}
        />
        <IconButton
          icon="copy"
          tip={t('list.copy')}
          aria-label={t('list.copyItem', { name })}
          disabled={total >= MAX_BLOCKS}
          onClick={() => onDuplicate(b.id)}
        />
        {confirm === b.id ? (
          <>
            <button type="button" className="btn btn--danger" onClick={() => onDelete(b.id)}>
              {t('list.delete')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => onConfirm(null)}>
              {t('list.keep')}
            </button>
          </>
        ) : (
          <IconButton icon="trash" tip={t('list.delete')} aria-label={t('move.deleteItem', { name })} onClick={() => onConfirm(b.id)} />
        )}
      </div>
      {errs && (
        <div className="alert alert--error" role="alert">
          {errs.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </div>
      )}
      {open && (
        <BlockEditor block={b} data={data} onChange={onChange} />
      )}
    </div>
  );
}

export function BlockList({ blocks, errors, selected, disabled, shopName, theme, data, onSelect, onChange }: Props) {
  const t = useTranslations('builder');
  const [confirm, setConfirm] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function add(type: BlockType, variant: string) {
    const block = newBlock(type, blocks, shopName, variant);
    const at = blocks.findIndex((b) => b.id === selected);
    const next = blocks.slice();
    next.splice(at < 0 ? next.length : at + 1, 0, block);
    onChange(next);
    onSelect(block.id);
  }

  function handleDragEnd(event: DragEndEvent) {
    const next = reorderById(blocks, String(event.active.id), event.over ? String(event.over.id) : null, disabled);
    if (next !== blocks) onChange(next);
  }

  return (
    <fieldset disabled={disabled}>
      <BlockPicker full={blocks.length >= MAX_BLOCKS} theme={theme} data={data} shopName={shopName} onPick={add} />
      {blocks.length === 0 && <div className="card muted">{t('list.empty')}</div>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} accessibility={dragText(blocks, t)} onDragEnd={handleDragEnd}>
        <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          {blocks.map((b, i) => (
            <SortableBlockItem
              key={b.id}
              block={b}
              index={i}
              total={blocks.length}
              errors={errors[b.id]}
              selected={selected === b.id}
              disabled={disabled}
              data={data}
              confirm={confirm}
              onSelect={onSelect}
              onChange={(next) => onChange(blocks.map((x) => (x.id === b.id ? next : x)))}
              onMove={(from, to) => onChange(move(blocks, from, to))}
              onDelete={(id) => {
                onChange(blocks.filter((x) => x.id !== id));
                setConfirm(null);
              }}
              onDuplicate={(id) => onChange(duplicateBlock(blocks, id))}
              onConfirm={setConfirm}
            />
          ))}
        </SortableContext>
      </DndContext>
    </fieldset>
  );
}
