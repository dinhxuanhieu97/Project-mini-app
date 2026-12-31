/** BR-A10. Thiếu cài riêng và cấu hình gói thì giữ nguyên tính năng hiện hành. */
export const FEATURES = {
  bookings: true,
  vouchers: true,
  feedback: true,
  dossiers: true,
  stock: true,
  product_csv: true,
  customers_export: true,
  members: true,
  wallet_gateways: true,
} as const;

export type FeatureKey = keyof typeof FEATURES;
export type FeatureFlags = Record<FeatureKey, boolean>;
export type FeatureLockReason = 'plan' | 'admin';
export type FeatureLockReasons = Partial<Record<FeatureKey, FeatureLockReason>>;
export type FeatureDecisions = Record<FeatureKey, {
  enabled: boolean;
  source: 'shop' | 'user' | 'plan' | 'default';
  expiresAt: string | null;
}>;
export interface PlatformFeatures {
  features: FeatureDecisions;
  shops: { id: string; name: string; features: FeatureDecisions }[];
}
