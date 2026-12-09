-- 014: biến thể sản phẩm. Dòng đơn chép tên biến thể lúc đặt (như tên và giá), variant_id không có FK
-- vì biến thể nằm trong JSON của sản phẩm và có thể bị xóa sau này.
ALTER TABLE order_items
  ADD COLUMN variant_id uuid,
  ADD COLUMN variant    text CHECK (variant IS NULL OR char_length(variant) BETWEEN 1 AND 40),
  ADD CONSTRAINT order_items_variant_pair CHECK ((variant_id IS NULL) = (variant IS NULL));
