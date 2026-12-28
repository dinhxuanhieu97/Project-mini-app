import { adminSql, type Shop } from './helpers';

export async function disableFeature(s: Shop, key: string) {
  await adminSql(`INSERT INTO feature_grants(id,merchant_id,feature,enabled,reason,created_by)
    VALUES(gen_random_uuid(),$1,$2,false,'Kiểm tra khi tắt',$3)`, [s.merchantId, key, s.userId]);
}
