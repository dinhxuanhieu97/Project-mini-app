-- 064: thay món +30 GB bằng +20 GB dung lượng, giá vẫn 449 Credit (449.000đ/12 tháng) (S565).
-- Món cũ chỉ ngừng bán: quyền lợi đã mua giữ đủ 30 GB tới hết hạn. Đơn đang chờ tiền cho món cũ báo "ngừng bán", tiền về thì nằm trong ví (BR-061).
INSERT INTO addons (key, name, entitlement_key, quota, price_credit, sort_order)
  VALUES ('storage-20gb', '+20 GB dung lượng', 'storage_bytes', 21474836480, 449, 20);
UPDATE addons SET active = false WHERE key = 'storage-30gb';
