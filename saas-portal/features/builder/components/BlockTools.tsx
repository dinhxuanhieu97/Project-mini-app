'use client';
import type { RawBlock } from '@saas/schema';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { IconButton } from '../../../components/ui/IconButton';
import { blockName, move } from '../lib/builder';

/** Đổi vị trí, ẩn, xóa ngay trong khung xem trước. Xóa vẫn hỏi lại, và Hoàn tác được. */
export function BlockTools({ blocks, id, top, onChange }: { blocks: RawBlock[]; id: string; top: number; onChange: (blocks: RawBlock[]) => void }) {
  const t = useTranslations('builder');
  const [confirm, setConfirm] = useState<string | null>(null);
  const at = blocks.findIndex((b) => b.id === id);
  const block = blocks[at];
  if (!block) return null;
  const name = blockName(block.type, t);

  return (
    <div className="phone__tools" style={{ top }} role="toolbar" aria-label={t('tools.label', { name })}>
      {confirm === id ? (
        <>
          <button type="button" className="btn btn--danger" onClick={() => onChange(blocks.filter((b) => b.id !== id))}>
            {t('list.delete')}
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => setConfirm(null)}>
            {t('list.keep')}
          </button>
        </>
      ) : (
        <>
          <IconButton icon="up" tip={t('move.up')} aria-label={t('tools.up', { name })} disabled={at === 0} onClick={() => onChange(move(blocks, at, at - 1))} />
          <IconButton icon="down" tip={t('move.down')} aria-label={t('tools.down', { name })} disabled={at === blocks.length - 1} onClick={() => onChange(move(blocks, at, at + 1))} />
          <IconButton icon="eye" tip={t('list.hide')} aria-label={t('tools.hide', { name })} onClick={() => onChange(blocks.map((b) => (b.id === id ? { ...b, hidden: true } : b)))} />
          <IconButton icon="trash" tip={t('list.delete')} aria-label={t('tools.delete', { name })} onClick={() => setConfirm(id)} />
        </>
      )}
    </div>
  );
}
