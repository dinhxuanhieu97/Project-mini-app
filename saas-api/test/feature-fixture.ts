import { adminSql, type Shop } from './helpers';

export async function enableFeature(s: Shop, key: 'members' | 'wallet_gateways') {
  await adminSql(`INSERT INTO feature_grants(id,merchant_id,feature,enabled,reason,created_by)
    VALUES(gen_random_uuid(),$1,$2,true,'Mở để kiểm tra',$3)`, [s.merchantId, key, s.userId]);
  return s;
}

export async function disableFeature(s: Shop, key: string) {
  await adminSql(`INSERT INTO feature_grants(id,merchant_id,feature,enabled,reason,created_by)
    VALUES(gen_random_uuid(),$1,$2,false,'Kiểm tra khi tắt',$3)
    ON CONFLICT (merchant_id,feature) WHERE revoked_at IS NULL DO UPDATE SET enabled=false`, [s.merchantId, key, s.userId]);
}
