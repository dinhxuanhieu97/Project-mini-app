'use client';
import { isBlockType, type RawBlock } from '@saas/schema';
import { useState } from 'react';
import { IconButton } from '../../../components/ui/IconButton';
import { BLOCK_META, move } from '../lib/builder';

/** Đổi vị trí, ẩn, xóa ngay trong khung xem trước. Xóa vẫn hỏi lại, và Hoàn tác được. */
export function BlockTools({ blocks, id, top, onChange }: { blocks: RawBlock[]; id: string; top: number; onChange: (blocks: RawBlock[]) => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const at = blocks.findIndex((b) => b.id === id);
  const block = blocks[at];
  if (!block) return null;
  const name = isBlockType(block.type) ? BLOCK_META[block.type].label : block.type;

  return (
    <div className="phone__tools" style={{ top }} role="toolbar" aria-label={`Thao tác với khối ${name}`}>
      {confirm === id ? (
        <>
          <button type="button" className="btn btn--danger" onClick={() => onChange(blocks.filter((b) => b.id !== id))}>
            Xóa khối
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => setConfirm(null)}>
            Giữ
          </button>
        </>
      ) : (
        <>
          <IconButton icon="up" tip="Đưa lên" aria-label={`Đưa khối ${name} lên trong khung xem trước`} disabled={at === 0} onClick={() => onChange(move(blocks, at, at - 1))} />
          <IconButton icon="down" tip="Đưa xuống" aria-label={`Đưa khối ${name} xuống trong khung xem trước`} disabled={at === blocks.length - 1} onClick={() => onChange(move(blocks, at, at + 1))} />
          <IconButton icon="eye" tip="Ẩn khối" aria-label={`Ẩn khối ${name} trong khung xem trước`} onClick={() => onChange(blocks.map((b) => (b.id === id ? { ...b, hidden: true } : b)))} />
          <IconButton icon="trash" tip="Xóa khối" aria-label={`Xóa khối ${name} trong khung xem trước`} onClick={() => setConfirm(id)} />
        </>
      )}
    </div>
  );
}
