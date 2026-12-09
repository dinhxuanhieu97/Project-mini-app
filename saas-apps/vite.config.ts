import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Chế độ web local: mở http://localhost:5173/?merchantId=<uuid>.
// Khi có Zalo Mini App (bước 0.2) sẽ bọc thêm zmp-sdk/zmp-ui để chạy trong Zalo.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
