#!/bin/sh
# Tạo bản WebP nhẹ cho ảnh mẫu (S460). Chạy sau khi thêm hoặc thay ảnh .jpg trong src/templates/images.
# Cần cwebp (macOS: brew install webp). Không có tham số: chỉ làm ảnh còn thiếu hoặc cũ hơn .jpg; `--all`: làm lại hết.
set -eu
cd "$(dirname "$0")/../src/templates/images"
for jpg in */*.jpg; do
  webp="${jpg%.jpg}.webp"
  if [ "${1:-}" = "--all" ] || [ ! -f "$webp" ] || [ "$jpg" -nt "$webp" ]; then
    cwebp -quiet -q 78 -m 6 -metadata icc "$jpg" -o "$webp"
    echo "$webp"
  fi
done
# Dấu của ảnh gốc, để test báo khi thay .jpg mà quên tạo lại .webp.
node -e '
const { createHash } = require("node:crypto"), fs = require("node:fs");
const out = {};
for (const slug of fs.readdirSync(".").sort()) {
  if (!fs.statSync(slug).isDirectory()) continue;
  const n = fs.readdirSync(slug).filter((f) => f.endsWith(".jpg")).map((f) => parseInt(f, 10)).sort((a, b) => a - b);
  out[slug] = n.map((i) => createHash("sha256").update(fs.readFileSync(`${slug}/${i}.jpg`)).digest("hex").slice(0, 12)).join(" ");
}
fs.writeFileSync("webp-sources.json", JSON.stringify(out, null, 1) + "\n");
'
