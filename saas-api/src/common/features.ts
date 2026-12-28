import { HttpStatus } from '@nestjs/common';
import { FEATURES, type FeatureFlags, type FeatureKey } from '@saas/schema';
import type { PoolClient } from 'pg';
import { ApiError } from './errors';

export function featureFlags(overrides: Partial<FeatureFlags>): FeatureFlags {
  const flags: FeatureFlags = { ...FEATURES };
  for (const key of Object.keys(FEATURES) as FeatureKey[]) flags[key] = overrides[key] ?? FEATURES[key];
  return flags;
}

/** `manage`: người đọc là chủ tiệm trong Portal, không phải khách của tiệm. */
export function checkFeature(key: FeatureKey, overrides: Partial<FeatureFlags>, manage = false) {
  if (!(overrides[key] ?? FEATURES[key])) {
    throw new ApiError(HttpStatus.FORBIDDEN, 'FEATURE_DISABLED', manage
      ? 'Tính năng này đang tắt cho cửa hàng của bạn. Dữ liệu cũ vẫn còn. Liên hệ đội hỗ trợ nếu cần mở lại.'
      : 'Cửa hàng đang tắt tính năng này. Vui lòng liên hệ cửa hàng để được hỗ trợ.');
  }
}

export async function shopFeatures(c: PoolClient) {
  const { rows } = await c.query('SELECT shop_feature_overrides() AS features');
  return featureFlags(rows[0].features);
}

export async function requireFeature(c: PoolClient, key: FeatureKey, manage = false) {
  checkFeature(key, await shopFeatures(c), manage);
}
