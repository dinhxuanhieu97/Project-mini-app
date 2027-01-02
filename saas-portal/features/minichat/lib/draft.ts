import type { AppConfig, ManageProfile } from '@saas/schema';
import { api, isRevisionConflict } from '../../../lib/client';

export interface ChatDraft { revision: number; config: AppConfig }
type Shop = { id: string; appId: string | null };
const path = (shop: Shop) => `/api/proxy/manage/apps/${shop.appId}/draft`;

export async function loadMiniChat(shop: Shop) {
  const [draft, profile] = await Promise.all([
    api<ChatDraft>(path(shop), { merchantId: shop.id }),
    api<ManageProfile>('/api/proxy/manage/profile', { merchantId: shop.id }),
  ]);
  return { draft, profile };
}

export async function saveMiniChat(shop: Shop, draft: ChatDraft, enabled: boolean) {
  try {
    const saved = await api<ChatDraft>(path(shop), {
      merchantId: shop.id, method: 'PUT',
      json: { revision: draft.revision, config: { ...draft.config, features: { ...draft.config.features, miniChat: enabled } } },
    });
    return { draft: saved, conflict: false };
  } catch (error) {
    if (!isRevisionConflict(error)) throw error;
    return { draft: await api<ChatDraft>(path(shop), { merchantId: shop.id }), conflict: true };
  }
}
