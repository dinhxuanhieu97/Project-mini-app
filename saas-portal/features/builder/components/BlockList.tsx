'use client';
import type { BlockData } from '@saas/blocks';
import { isBlockType, type AppConfig, type BlockType, type RawBlock } from '@saas/schema';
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
import { BLOCK_META, MAX_BLOCKS, duplicateBlock, move, newBlock, reorderById } from '../lib/builder';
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
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: b.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
  };

  const label = isBlockType(b.type) ? BLOCK_META[b.type].label : b.type;
  const name = `${label} (vị trí ${i + 1})`;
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
          data-tip="Kéo để đổi vị trí"
          {...attributes}
          {...listeners}
          aria-label={`Kéo để đổi vị trí ${name}`}
          aria-disabled={disabled || undefined}
        >
          ⠿
        </span>
        <button
          type="button"
          className="block-item__title"
          aria-expanded={open}
          aria-label={`Sửa ${name}`}
          onClick={() => onSelect(open ? null : b.id)}
        >
          <strong>{label}</strong>
          <small>
            {b.hidden ? 'Đang ẩn' : summary || 'Đang hiện'}
            {errs && ` · ${errs.length} lỗi`}
          </small>
        </button>
        <IconButton icon="up" tip="Đưa lên" aria-label={`Đưa ${name} lên`} disabled={i === 0} onClick={() => onMove(i, i - 1)} />
        <IconButton icon="down" tip="Đưa xuống" aria-label={`Đưa ${name} xuống`} disabled={i === total - 1} onClick={() => onMove(i, i + 1)} />
        <IconButton
          icon={b.hidden ? 'eyeOff' : 'eye'}
          tip={b.hidden ? 'Hiện khối' : 'Ẩn khối'}
          aria-label={`${b.hidden ? 'Hiện' : 'Ẩn'} ${name}`}
          onClick={() => onChange({ ...b, hidden: !b.hidden })}
        />
        <IconButton
          icon="copy"
          tip="Nhân bản"
          aria-label={`Nhân bản ${name}`}
          disabled={total >= MAX_BLOCKS}
          onClick={() => onDuplicate(b.id)}
        />
        {confirm === b.id ? (
          <>
            <button type="button" className="btn btn--danger" onClick={() => onDelete(b.id)}>
              Xóa khối
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => onConfirm(null)}>
              Giữ
            </button>
          </>
        ) : (
          <IconButton icon="trash" tip="Xóa khối" aria-label={`Xóa ${name}`} onClick={() => onConfirm(b.id)} />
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
      {blocks.length === 0 && <div className="card muted">Trang chủ chưa có khối nào.</div>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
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
