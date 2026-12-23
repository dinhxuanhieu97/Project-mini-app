/** Lời đọc cho trình đọc màn hình khi kéo khối; không truyền thì dnd-kit đọc tiếng Anh kèm mã khối (S413). */
import type { DndContextProps } from '@dnd-kit/core';
import type { RawBlock } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';
import { blockName } from './builder';

export function dragText(blocks: RawBlock[], t: T<'builder'>): NonNullable<DndContextProps['accessibility']> {
  const total = blocks.length;
  const at = (id: string | number) => blocks.findIndex((b) => b.id === id);
  const name = (id: string | number) => t('list.named', { block: blockName(blocks[at(id)]?.type ?? '', t), n: at(id) + 1 });
  return {
    screenReaderInstructions: { draggable: t('dragging.help') },
    announcements: {
      onDragStart: ({ active }) => t('dragging.start', { name: name(active.id) }),
      onDragOver: ({ active, over }) =>
        over ? t('dragging.over', { name: name(active.id), n: at(over.id) + 1, total }) : t('dragging.out', { name: name(active.id) }),
      onDragEnd: ({ active, over }) =>
        over ? t('dragging.end', { name: name(active.id), n: at(over.id) + 1, total }) : t('dragging.cancel', { name: name(active.id) }),
      onDragCancel: ({ active }) => t('dragging.cancel', { name: name(active.id) }),
    },
  };
}
