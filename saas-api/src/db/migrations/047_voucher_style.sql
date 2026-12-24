-- 047: mẫu vé của mã giảm giá (S451, BR-029). Mã đã có giữ mẫu đầu.
ALTER TABLE vouchers ADD COLUMN style text NOT NULL DEFAULT 'stub'
  CHECK (style IN ('stub', 'header', 'solid', 'perforated', 'framed', 'striped'));
