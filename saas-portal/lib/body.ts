/** Thân tối đa của các đường đăng nhập (JSON vài trường). */
export const AUTH_BODY_MAX = 64 * 1024;
/** Thân tối đa đi qua proxy: ảnh lớn nhất API nhận là 3 MB. */
export const PROXY_BODY_MAX = 4 * 1024 * 1024;

/**
 * Đọc thân request, dừng ngay khi vượt `max` và trả null. Đếm byte thật vì `content-length` có thể vắng (gửi từng khúc);
 * `req.text()`, `req.json()`, `req.arrayBuffer()` đọc hết vào bộ nhớ nên không dùng trực tiếp ở route.
 */
export async function readBody(req: Request, max: number): Promise<ArrayBuffer | null> {
  if (Number(req.headers.get('content-length') ?? 0) > max) return null;
  if (!req.body) return new ArrayBuffer(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}

export async function readText(req: Request, max: number): Promise<string | null> {
  const body = await readBody(req, max);
  return body && new TextDecoder().decode(body);
}
