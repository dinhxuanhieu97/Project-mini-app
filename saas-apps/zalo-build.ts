import type { UserConfig } from 'vite';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function checkZaloEnv(api?: string, merchantId?: string) {
  if (!api || !/^https:\/\//i.test(api) || !URL.canParse(api)) {
    throw new Error('Cần đặt VITE_API_URL là địa chỉ API hợp lệ bắt đầu bằng https://');
  }
  if (!merchantId || !UUID.test(merchantId)) {
    throw new Error('Cần đặt VITE_MERCHANT_ID là mã UUID hợp lệ của cửa hàng thử.');
  }
}

export function checkZaloFiles(paths: string[], files: Map<string, string | Uint8Array>) {
  for (const path of paths) {
    if (!files.has(path)) throw new Error(`Thiếu tệp ${path} đã khai trong app-config.json`);
  }
  for (const [name, source] of files) {
    const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source;
    if (bytes.byteLength > 3_000_000) throw new Error(`Tệp ${name} vượt quá 3 MB`);
    if (typeof source === 'string' && /(?:^|["'(\s`])\/assets\//.test(source)) {
      throw new Error(`Tệp ${name} còn đường dẫn tuyệt đối /assets/`);
    }
  }
}

export function zaloBuild(env: Record<string, string>, config: { listCSS: string[]; listSyncJS: string[] }): UserConfig {
  checkZaloEnv(env.VITE_API_URL, env.VITE_MERCHANT_ID);
  return {
    base: './',
    publicDir: false,
    build: {
      outDir: 'dist-zalo',
      modulePreload: { polyfill: false },
      cssCodeSplit: false,
      rollupOptions: {
        // Zalo tự tạo HTML và gắn các tệp trong app-config.json.
        input: 'src/main.tsx',
        output: {
          entryFileNames: 'assets/index.module.js',
          chunkFileNames: 'assets/[name].[hash].module.js',
          assetFileNames: (asset) => asset.names[0]?.endsWith('.css') ? 'assets/index.css' : 'assets/[name].[hash][extname]',
        },
        plugins: [{
          name: 'check-zalo-files',
          writeBundle(_, bundle) {
            const files = new Map<string, string | Uint8Array>();
            for (const file of Object.values(bundle)) {
              files.set(file.fileName, file.type === 'chunk' ? file.code : file.source);
            }
            checkZaloFiles([...config.listCSS, ...config.listSyncJS], files);
          },
        }],
      },
    },
  };
}
